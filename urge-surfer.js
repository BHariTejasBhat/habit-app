// urge-surfer.js
// Module implementing a full-screen Urge Surfer with procedural Web Audio synthesis
// and a 3 minute decay + EMA logging. Uses only native Web Audio API and vanilla JS.

class UrgeAudioEngine {
  constructor(options = {}) {
    this.initialMasterGain = options.initialMasterGain ?? 0.45;
    this.minMasterGain = options.minMasterGain ?? 0.02;
    this.initialLfoFreq = options.initialLfoFreq ?? 0.14;
    this.finalLfoFreq = options.finalLfoFreq ?? 0.05;
    this.baseFilterFreq = options.baseFilterFreq ?? 700;
    this.filterQ = options.filterQ ?? 0.85;
    this.lfoDepth = options.lfoDepth ?? 420;
    this.totalDuration = options.totalDuration ?? 180;

    this.ctx = null;
    this.masterGain = null;
    this.noiseSource = null;
    this.filter = null;
    this.lfo = null;
    this.lfoGain = null;

    this.startedAt = null;
    this._isRunning = false;
  }

  async init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.initialMasterGain, this.ctx.currentTime);

    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.setValueAtTime(this.baseFilterFreq, this.ctx.currentTime);
    this.filter.Q.setValueAtTime(this.filterQ, this.ctx.currentTime);

    this.lfo = this.ctx.createOscillator();
    this.lfo.type = 'sine';
    this.lfo.frequency.setValueAtTime(this.initialLfoFreq, this.ctx.currentTime);

    this.lfoGain = this.ctx.createGain();
    this.lfoGain.gain.setValueAtTime(this.lfoDepth, this.ctx.currentTime);

    this.lfo.connect(this.lfoGain);
    this.lfoGain.connect(this.filter.frequency);

    const bufferSize = 2 * this.ctx.sampleRate;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.4;
    }
    this.noiseSource = this.ctx.createBufferSource();
    this.noiseSource.buffer = noiseBuffer;
    this.noiseSource.loop = true;

    this.noiseSource.connect(this.filter);
    this.filter.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this._isRunning = false;
  }

  async start() {
    if (!this.ctx) await this.init();

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    this.noiseSource.start(now);
    this.lfo.start(now);

    this.startedAt = Date.now();
    this.scheduleTemporalDecay();
    this._isRunning = true;
  }

  scheduleTemporalDecay() {
    const now = this.ctx.currentTime;
    const endTime = now + this.totalDuration;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.initialMasterGain, now);
    this.masterGain.gain.linearRampToValueAtTime(this.minMasterGain, endTime);

    this.lfo.frequency.cancelScheduledValues(now);
    this.lfo.frequency.setValueAtTime(this.initialLfoFreq, now);
    this.lfo.frequency.linearRampToValueAtTime(this.finalLfoFreq, endTime);
  }

  async fadeOutAndStop(fadeDuration = 3.0) {
    if (!this.ctx || !this._isRunning) return;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + fadeDuration);

    setTimeout(() => {
      try {
        if (this.noiseSource) {
          this.noiseSource.stop();
          this.noiseSource.disconnect();
        }
        if (this.lfo) {
          this.lfo.stop();
          this.lfo.disconnect();
        }
        if (this.lfoGain) this.lfoGain.disconnect();
        if (this.filter) this.filter.disconnect();
        if (this.masterGain) this.masterGain.disconnect();
      } catch (e) {
        console.warn('Error stopping audio nodes:', e);
      } finally {
        this._isRunning = false;
      }
    }, fadeDuration * 1000);
  }

  async stop() {
    try {
      if (this.noiseSource) {
        this.noiseSource.stop();
        this.noiseSource.disconnect();
      }
      if (this.lfo) {
        this.lfo.stop();
        this.lfo.disconnect();
      }
      if (this.lfoGain) this.lfoGain.disconnect();
      if (this.filter) this.filter.disconnect();
      if (this.masterGain) this.masterGain.disconnect();
    } catch (e) {
      console.warn('Error during stop:', e);
    } finally {
      this._isRunning = false;
    }
  }
}

(function () {
  // Elements expected in the host HTML (see integration fragment)
  const modalWrapper = document.getElementById('urge-modal');
  const panel = document.getElementById('urge-panel');
  const backdrop = document.getElementById('urge-backdrop');
  const successPanel = document.getElementById('urge-success');
  const defusionTextEl = document.getElementById('defusion-text');
  const exitBtn = document.getElementById('urge-exit');
  const fab = document.getElementById('urge-fab');
  const triggerGrid = document.getElementById('trigger-grid');
  const thanksEl = document.getElementById('ema-thanks');

  const DEFUSION_PHRASES = [
    "This urge is a wave; it will peak and break.",
    "You are the ocean, not the storm.",
    "Notice the urge, don't follow it.",
    "Urges come and go — they are not commands.",
    "I can observe this sensation without acting on it."
  ];
  let defusionIndex = 0;
  let defusionIntervalId = null;

  let engine = null;
  let totalSeconds = 180;
  let completionTimeoutId = null;
  let completionTimestamp = null;
  let modalOpen = false;

  function showModal() {
    if (!modalWrapper) return;
    modalWrapper.classList.add('urge-open');
    modalWrapper.setAttribute('aria-hidden', 'false');
    modalWrapper.style.pointerEvents = 'auto';
    exitBtn && exitBtn.focus();
    document.body.style.overflow = 'hidden';
    modalOpen = true;
  }

  function hideModal() {
    if (!modalWrapper) return;
    modalWrapper.classList.remove('urge-open');
    modalWrapper.setAttribute('aria-hidden', 'true');
    modalWrapper.style.pointerEvents = 'none';
    document.body.style.overflow = '';
    modalOpen = false;
  }

  function startDefusionCycle() {
    if (!defusionTextEl) return;
    defusionTextEl.textContent = DEFUSION_PHRASES[defusionIndex % DEFUSION_PHRASES.length];
    defusionIntervalId = setInterval(() => {
      defusionIndex = (defusionIndex + 1) % DEFUSION_PHRASES.length;
      defusionTextEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
      defusionTextEl.textContent = DEFUSION_PHRASES[defusionIndex];
    }, 10000);
  }

  function stopDefusionCycle() {
    if (defusionIntervalId) {
      clearInterval(defusionIntervalId);
      defusionIntervalId = null;
    }
  }

  async function openModal() {
    if (modalOpen) return;

    engine = new UrgeAudioEngine({ totalDuration: totalSeconds });

    try {
      await engine.init();
      await engine.start();

      showModal();
      startDefusionCycle();

      completionTimestamp = Date.now() + totalSeconds * 1000;
      completionTimeoutId = setTimeout(onCompleteSurf, totalSeconds * 1000);

      if (successPanel) {
        successPanel.classList.add('hidden');
        successPanel.classList.remove('flex');
      }
    } catch (err) {
      console.error('Could not start UrgeAudioEngine:', err);
      showModal();
      startDefusionCycle();
      completionTimestamp = Date.now() + totalSeconds * 1000;
      completionTimeoutId = setTimeout(onCompleteSurf, totalSeconds * 1000);
    }
  }

  async function onCompleteSurf() {
    if (engine) {
      await engine.fadeOutAndStop(3.0);
    }
    stopDefusionCycle();

    if (panel) panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, fill: 'forwards', easing: 'ease-out' });
    setTimeout(() => {
      if (successPanel) {
        successPanel.classList.remove('hidden');
        successPanel.classList.add('flex');
      }
      if (panel) panel.style.opacity = '';
    }, 520);

    if (triggerGrid) {
      const triggers = triggerGrid.querySelectorAll('.trigger-btn');
      triggers.forEach(btn => {
        btn.addEventListener('click', onTriggerSelected);
      });
    }
  }

  function onTriggerSelected(e) {
    const trigger = e.currentTarget.dataset.trigger || 'Unknown';
    const endAt = Date.now();
    const actualDurationSec = Math.round((endAt - (completionTimestamp - totalSeconds * 1000)) / 1000);
    const urgeLog = {
      id: `urge_${Date.now()}`,
      timestamp: new Date().toISOString(),
      trigger: trigger,
      duration_seconds: actualDurationSec,
      method: 'urge_surfer',
      notes: null
    };

    const key = 'urge_logs';
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      arr.push(urgeLog);
      localStorage.setItem(key, JSON.stringify(arr));
    } catch (err) {
      console.warn('Failed to persist urge log:', err);
    }

    if (thanksEl) thanksEl.classList.remove('hidden');
    const triggers = triggerGrid.querySelectorAll('.trigger-btn');
    triggers.forEach(b => b.disabled = true);

    setTimeout(closeModal, 1100);
  }

  async function onUserExit() {
    if (completionTimeoutId) {
      clearTimeout(completionTimeoutId);
      completionTimeoutId = null;
    }
    stopDefusionCycle();
    if (engine) {
      await engine.fadeOutAndStop(1.2);
    }
    closeModal();
  }

  async function closeModal() {
    hideModal();
    if (completionTimeoutId) {
      clearTimeout(completionTimeoutId);
      completionTimeoutId = null;
    }
    stopDefusionCycle();
    if (engine) {
      try {
        await engine.stop();
      } catch (e) {
        console.warn('Error stopping engine:', e);
      } finally {
        engine = null;
      }
    }
    if (successPanel) {
      successPanel.classList.add('hidden');
      successPanel.classList.remove('flex');
    }
    const triggers = triggerGrid ? triggerGrid.querySelectorAll('.trigger-btn') : [];
    triggers.forEach(b => b.disabled = false);
    if (thanksEl) thanksEl.classList.add('hidden');
  }

  if (fab) {
    fab.addEventListener('click', async (ev) => {
      ev.preventDefault();
      if (modalOpen) return;
      await openModal();
    });
  } else {
    console.warn('Urge Surfer FAB not found. To open the module, call openModal() manually.');
  }

  if (exitBtn) {
    exitBtn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      await onUserExit();
    });
  }

  document.addEventListener('keydown', (ev) => {
    if (!modalOpen) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
    }
  });

  window.UrgeSurfer = { open: openModal, close: closeModal, isOpen: () => modalOpen };
})();
