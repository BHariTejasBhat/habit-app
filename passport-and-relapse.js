// passport-and-relapse.js
// Renders Travel Passport grid and implements the 'Log a Layover' relapse autopsy wizard.

const STORAGE_KEY = 'travel_passport_app_state_v1';

const ALL_COUNTRIES = [
  { id: 'tokyo', label: 'Tokyo, Japan', img: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=800&q=80' },
  { id: 'kyoto', label: 'Kyoto, Japan', img: 'https://images.unsplash.com/photo-1505765057562-9ff452e896f6?auto=format&fit=crop&w=800&q=80' },
  { id: 'seoul', label: 'Seoul, South Korea', img: 'https://images.unsplash.com/photo-1549693578-d683be217e58?auto=format&fit=crop&w=800&q=80' },
  { id: 'bangkok', label: 'Bangkok, Thailand', img: 'https://images.unsplash.com/photo-1504494683940-8f0d0e05fd4a?auto=format&fit=crop&w=800&q=80' },
  { id: 'lisbon', label: 'Lisbon, Portugal', img: 'https://images.unsplash.com/photo-1505765057562-9ff452e896f6?auto=format&fit=crop&w=800&q=80' },
  { id: 'marrakesh', label: 'Marrakesh, Morocco', img: 'https://images.unsplash.com/photo-1512408962361-2c4f585aa3f4?auto=format&fit=crop&w=800&q=80' },
  { id: 'nyc', label: 'New York, USA', img: 'https://images.unsplash.com/photo-1467269204594-9661b134dd2b?auto=format&fit=crop&w=800&q=80' },
  { id: 'rio', label: 'Rio de Janeiro, Brazil', img: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=800&q=80' },
  { id: 'santorini', label: 'Santorini, Greece', img: 'https://images.unsplash.com/photo-1505765057562-9ff452e896f6?auto=format&fit=crop&w=800&q=80' }
];

function readJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.warn('Failed to parse JSON from localStorage:', key, e);
    return fallback;
  }
}

function writeJSON(key, obj) {
  try {
    localStorage.setItem(key, JSON.stringify(obj));
  } catch (e) {
    console.warn('Failed to write JSON to localStorage:', key, e);
  }
}

function emitAppStateUpdated(newState) {
  window.dispatchEvent(new CustomEvent('app-state-updated', { detail: newState }));
}

const passportGrid = document.getElementById('passport-grid');

function renderPassportGrid() {
  const appState = readJSON(STORAGE_KEY, { currentStreak: 0, passportStamps: [], lastCheckInDate: null });
  const unlockedSet = new Set(appState.passportStamps || []);
  passportGrid.innerHTML = '';

  ALL_COUNTRIES.forEach(country => {
    const unlocked = unlockedSet.has(country.id);
    const card = document.createElement('div');
    card.className = [
      'relative', 'rounded-lg', 'overflow-hidden', 'transform', 'transition', 'duration-200', 'hover:scale-105', 'focus-within:scale-105', 'cursor-pointer'
    ].join(' ');

    const img = document.createElement('img');
    img.src = country.img;
    img.alt = country.label;
    img.decoding = 'async';
    img.className = ['w-full', 'h-28', 'object-cover', 'block', 'transition', 'duration-200'].join(' ');

    if (unlocked) {
      card.classList.add('shadow-md', 'ring-1', 'ring-slate-800');
      img.classList.remove('grayscale', 'opacity-60');
      img.classList.add('opacity-100');
    } else {
      img.classList.add('filter', 'grayscale', 'opacity-60');
    }

    const caption = document.createElement('div');
    caption.className = 'px-3 py-2 bg-slate-900/70 backdrop-blur-sm text-slate-100 text-sm';
    caption.textContent = country.label;

    card.appendChild(img);
    card.appendChild(caption);

    if (!unlocked) {
      const lockOverlay = document.createElement('div');
      lockOverlay.className = 'absolute inset-0 flex items-center justify-center pointer-events-none';
      lockOverlay.innerHTML = `\
        <div class="flex items-center justify-center w-12 h-12 rounded-full bg-slate-900/60">\
          <svg class="w-6 h-6 text-slate-300" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">\
            <path d="M12 15v-2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>\
            <rect x="6" y="10" width="12" height="8" rx="2" stroke="currentColor" stroke-width="1.2" fill="none"/>\
            <path d="M8 10V8a4 4 0 018 0v2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>\
          </svg>\
        </div>\
      `;
      card.appendChild(lockOverlay);
    } else {
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-pressed', 'false');
      card.addEventListener('click', () => {
        card.animate([{ transform: 'scale(1.05)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
      });
      card.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          card.click();
        }
      });
    }

    passportGrid.appendChild(card);
  });
}

// Relapse wizard
const reportLapseBtn = document.getElementById('report-lapse-btn');
const wizard = document.getElementById('relapse-wizard');
const relapseForm = document.getElementById('relapse-form');
const nextBtn = document.getElementById('relapse-next');
const backBtn = document.getElementById('relapse-back');
const cancelBtn = document.getElementById('relapse-cancel');
const submitBtn = document.getElementById('relapse-submit');
const affectBtns = document.querySelectorAll('.affect-btn');
const affectInput = document.getElementById('affect-input');
const contextInput = document.getElementById('context-input');
const actionInput = document.getElementById('action-input');
const confirmationPanel = document.getElementById('relapse-confirmation');

let currentStep = 1;
const MAX_STEP = 3;

function openWizard() {
  wizard.classList.remove('hidden');
  showStep(1);
  setTimeout(() => { const first = document.querySelector('.affect-btn'); if (first) first.focus(); }, 80);
  document.body.style.overflow = 'hidden';
}

function closeWizard() {
  wizard.classList.add('hidden');
  document.body.style.overflow = '';
  relapseForm.reset();
  affectInput.value = '';
  contextInput.value = '';
  actionInput.value = '';
  confirmationPanel.classList.add('hidden');

  // Reset undo & self-compassion UI elements (if present)
  const undoBtn = document.getElementById('relapse-undo');
  const selfCompBtn = document.getElementById('self-compassion-btn');
  const undoFeedback = document.getElementById('undo-feedback');
  if (undoBtn) {
    undoBtn.disabled = false;
    undoBtn.classList.remove('opacity-50');
    undoBtn.classList.add('hidden');
    undoBtn.textContent = 'Undo (10s)';
    try { undoBtn.replaceWith(undoBtn.cloneNode(true)); } catch(e) {}
  }
  if (selfCompBtn) {
    selfCompBtn.disabled = false;
    selfCompBtn.textContent = 'Add a self-compassion note';
    selfCompBtn.classList.remove('hidden');
  }
  if (undoFeedback) undoFeedback.classList.add('hidden');

  const steps = relapseForm.querySelectorAll('.relapse-step');
  steps.forEach((s, idx) => {
    if (idx === 0) { s.classList.remove('hidden'); s.setAttribute('aria-hidden', 'false'); } else { s.classList.add('hidden'); s.setAttribute('aria-hidden', 'true'); }
  });
  currentStep = 1;
  nextBtn.classList.remove('hidden');
  backBtn.classList.add('hidden');
  submitBtn.classList.add('hidden');
  nextBtn.textContent = 'Next';
}

function showStep(stepIndex) {
  currentStep = stepIndex;
  const steps = relapseForm.querySelectorAll('.relapse-step');
  steps.forEach(s => s.classList.add('hidden'), s => s.setAttribute('aria-hidden', 'true'));
  const active = relapseForm.querySelector(`[data-step="${stepIndex}"]`);
  if (active) { active.classList.remove('hidden'); active.setAttribute('aria-hidden', 'false'); }

  if (stepIndex >= 2) backBtn.classList.remove('hidden'); else backBtn.classList.add('hidden');

  if (stepIndex === MAX_STEP) { submitBtn.classList.remove('hidden'); nextBtn.classList.add('hidden'); } else { submitBtn.classList.add('hidden'); nextBtn.classList.remove('hidden'); }
}

nextBtn.addEventListener('click', (e) => {
  e.preventDefault();
  if (currentStep === 1) { if (!affectInput.value) { const btnWrap = document.querySelectorAll('.affect-btn'); btnWrap.forEach(b => b.animate([{ transform: 'translateY(-3px)' }, { transform: 'translateY(0)' }], { duration: 180 })); return; } }
  if (currentStep < MAX_STEP) { showStep(currentStep + 1); }
});

backBtn.addEventListener('click', (e) => { e.preventDefault(); if (currentStep > 1) showStep(currentStep - 1); });
cancelBtn.addEventListener('click', (e) => { e.preventDefault(); closeWizard(); });
reportLapseBtn.addEventListener('click', (e) => { e.preventDefault(); openWizard(); });

affectBtns.forEach(btn => { btn.addEventListener('click', (e) => { const val = e.currentTarget.dataset.value; affectInput.value = val; affectBtns.forEach(b => b.classList.remove('ring-2', 'ring-teal-400', 'bg-teal-600', 'text-slate-900')); e.currentTarget.classList.add('ring-2', 'ring-teal-400', 'bg-teal-600', 'text-slate-900'); }); });

relapseForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const selectedAffect = affectInput.value || '';
  const context = (contextInput.value || '').trim();
  const action = (actionInput.value || '').trim();

  if (!selectedAffect) { alert('Please select the emotion that was dominant before the detour.'); return; }
  if (!context) { alert('Please describe where you were located when this happened.'); return; }
  if (!action) { alert('Please enter one specific action you can try next time.'); return; }

  // Preserve previous app state so we can offer an undo affordance
  const previousAppState = readJSON(STORAGE_KEY, { currentStreak: 0, passportStamps: [], lastCheckInDate: null });

  const record = { id: `layover_${Date.now()}`, timestamp: new Date().toISOString(), affect: selectedAffect, context: context, corrective_action: action, note: 'User-submitted detour assessment' };

  // Persist the autopsy record
  const key = 'relapse_autopsies';
  const existing = readJSON(key, []);
  existing.push(record);
  writeJSON(key, existing);

  // Critical: Reset only the immediate streak, preserve passport stamps to avoid AVE
  const appState = readJSON(STORAGE_KEY, { currentStreak: 0, passportStamps: [], lastCheckInDate: null });
  const preservedStamps = Array.isArray(appState.passportStamps) ? appState.passportStamps : [];

  // Save previous values needed for undo
  const previousStreak = appState.currentStreak || 0;
  const previousLastCheck = appState.lastCheckInDate || null;
  const lastAutopsyId = record.id;

  appState.currentStreak = 0;
  appState.lastCheckInDate = null;
  appState.passportStamps = preservedStamps;

  writeJSON(STORAGE_KEY, appState);
  emitAppStateUpdated(appState);

  // Show confirmation and reveal undo + self-compassion affordances
  relapseForm.querySelectorAll('.relapse-step').forEach(s => s.classList.add('hidden'));
  confirmationPanel.classList.remove('hidden');

  nextBtn.classList.add('hidden');
  backBtn.classList.add('hidden');
  submitBtn.classList.add('hidden');

  renderPassportGrid();

  // Show undo button and start countdown (10 seconds)
  const undoBtn = document.getElementById('relapse-undo');
  const selfCompBtn = document.getElementById('self-compassion-btn');
  const undoFeedback = document.getElementById('undo-feedback');
  if (undoBtn) {
    let secondsLeft = 10;
    undoBtn.textContent = `Undo (${secondsLeft}s)`;
    undoBtn.disabled = false;
    undoBtn.classList.remove('hidden');

    const countdown = setInterval(() => {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        clearInterval(countdown);
        // disable undo affordance after window
        undoBtn.disabled = true;
        undoBtn.classList.add('opacity-50');
        undoBtn.textContent = 'Undo';
        // auto-close after short pause
        setTimeout(() => closeWizard(), 1800);
      } else {
        undoBtn.textContent = `Undo (${secondsLeft}s)`;
      }
    }, 1000);

    // Undo handler: revert app state and remove autopsy entry
    const onUndo = (evt) => {
      evt.preventDefault();
      clearInterval(countdown);

      // Restore previous app state (only the streak / lastCheck, stamps are preserved)
      const restoredState = readJSON(STORAGE_KEY, { currentStreak: 0, passportStamps: [], lastCheckInDate: null });
      restoredState.currentStreak = previousStreak;
      restoredState.lastCheckInDate = previousLastCheck;
      // Ensure passportStamps remain untouched
      writeJSON(STORAGE_KEY, restoredState);
      emitAppStateUpdated(restoredState);

      // Remove the autopsy record we just added (best-effort: remove by id)
      try {
        const autoKey = 'relapse_autopsies';
        const arr = readJSON(autoKey, []);
        const filtered = arr.filter(r => r.id !== lastAutopsyId);
        writeJSON(autoKey, filtered);
      } catch (err) {
        console.warn('Failed to remove autopsy record on undo', err);
      }

      // Provide feedback to the user
      if (undoFeedback) {
        undoFeedback.classList.remove('hidden');
        undoFeedback.textContent = 'Streak restored.';
      }

      // disable undo button and cleanup
      undoBtn.disabled = true;
      undoBtn.classList.add('opacity-50');
      undoBtn.removeEventListener('click', onUndo);

      // Close soon after undo
      setTimeout(() => closeWizard(), 1200);
    };

    undoBtn.addEventListener('click', onUndo);
  }

  // Self-compassion note handler (optional): prompt and attach to the autopsy record
  if (selfCompBtn) {
    selfCompBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      const note = prompt('Write a short self-compassionate note to yourself:', 'I did my best in a hard moment.');
      if (note !== null) {
        try {
          const autoKey = 'relapse_autopsies';
          const arr = readJSON(autoKey, []);
          const idx = arr.findIndex(r => r.id === lastAutopsyId);
          if (idx !== -1) {
            arr[idx].self_compassion_note = note;
            writeJSON(autoKey, arr);
            // give gentle UI feedback
            selfCompBtn.textContent = 'Saved ✓';
            selfCompBtn.disabled = true;
          }
        } catch (err) {
          console.warn('Failed to save self-compassion note:', err);
        }
      }
    });
  }

  // If undo not used, auto-close will occur after countdown completion above
});

renderPassportGrid();
window.addEventListener('app-state-updated', (ev) => { renderPassportGrid(); });
