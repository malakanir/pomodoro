/*
 * Pomodoro — perekat DOM.
 * Logika murni ada di timer.js (window.PomodoroCore).
 */
(function () {
  'use strict';

  const Core = window.PomodoroCore;
  if (!Core) {
    if (window.console) window.console.error('PomodoroCore belum dimuat.');
    return;
  }

  const KEY_SETTINGS = 'pomodoro.settings.v1';
  const KEY_HISTORY = 'pomodoro.history.v1';
  const KEY_THEME = 'pomodoro.theme';
  const MAX_HISTORY = 800;
  const BASE_TITLE = 'Pomodoro — Timer Fokus dan Istirahat';
  const LABELS = { focus: 'Fokus', short: 'Istirahat singkat', long: 'Istirahat panjang' };
  const RING_RADIUS = 146;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const TICK_MS = 200;

  const $ = function (id) {
    return document.getElementById(id);
  };

  const root = document.documentElement;
  const timeDisplay = $('timeDisplay');
  const modeName = $('modeName');
  const dial = document.querySelector('.dial');
  const ringProgress = $('ringProgress');
  const pips = $('pips');
  const cycleLabel = $('cycleLabel');
  const primaryBtn = $('primaryBtn');
  const primaryLabel = $('primaryLabel');
  const resetBtn = $('resetBtn');
  const skipBtn = $('skipBtn');
  const caption = $('caption');
  const liveRegion = $('liveRegion');
  const themeBtn = $('themeBtn');
  const settingsBtn = $('settingsBtn');
  const tabButtons = Array.prototype.slice.call(document.querySelectorAll('.mode-tab'));
  const tabsWrap = document.querySelector('.modes');
  const timerPanel = $('timerPanel');

  const settingsDialog = $('settingsDialog');
  const settingsForm = $('settingsForm');
  const settingsError = $('settingsError');
  const focusInput = $('focusInput');
  const shortInput = $('shortInput');
  const longInput = $('longInput');
  const roundsInput = $('roundsInput');
  const autoBreaksInput = $('autoBreaksInput');
  const autoFocusInput = $('autoFocusInput');
  const soundInput = $('soundInput');

  const todayCount = $('todayCount');
  const todayMinutes = $('todayMinutes');
  const todaySummary = $('todaySummary');
  const weekBars = $('weekBars');

  const FIELDS = [
    { key: 'focusMin', input: focusInput, label: 'Fokus', unit: 'menit' },
    { key: 'shortMin', input: shortInput, label: 'Istirahat singkat', unit: 'menit' },
    { key: 'longMin', input: longInput, label: 'Istirahat panjang', unit: 'menit' },
    { key: 'roundsBeforeLong', input: roundsInput, label: 'Ronde per siklus', unit: 'ronde' },
  ];

  /* ---------- penyimpanan lokal ---------- */

  function readJSON(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      /* Penyimpanan penuh atau diblokir: timer tetap jalan. */
    }
  }

  /* ---------- state ---------- */

  let settings = Core.normalizeSettings(readJSON(KEY_SETTINGS, null));
  let history = Core.sanitizeHistory(readJSON(KEY_HISTORY, []));

  const state = {
    mode: 'focus',
    cycleDone: 0,
    status: 'idle', // idle | running | paused
    totalSec: Core.durationSeconds('focus', settings),
    remainingMs: Core.durationSeconds('focus', settings) * 1000,
    endAt: 0,
  };

  let timerId = 0;
  let wakeLock = null;
  let audioCtx = null;

  /* ---------- render ---------- */

  function clockText() {
    const secs = Math.max(0, Math.ceil(state.remainingMs / 1000));
    return Core.formatClock(secs);
  }

  function renderModes() {
    tabButtons.forEach(function (tab) {
      const selected = tab.dataset.mode === state.mode;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
    });
    timerPanel.setAttribute('aria-labelledby', 'tab-' + state.mode);
  }

  function renderClock() {
    const text = clockText();
    if (timeDisplay.textContent !== text) timeDisplay.textContent = text;
    const label = LABELS[state.mode];
    if (modeName.textContent !== label) modeName.textContent = label;
  }

  function renderRing() {
    const progress = state.totalSec > 0 ? state.remainingMs / (state.totalSec * 1000) : 0;
    const clamped = Math.min(1, Math.max(0, progress));
    ringProgress.style.strokeDasharray = RING_CIRCUMFERENCE + ' ' + RING_CIRCUMFERENCE;
    ringProgress.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - clamped));
  }

  function renderCycle() {
    const total = settings.roundsBeforeLong;
    const done = Math.max(0, Math.min(state.cycleDone, total));
    const current = state.mode === 'focus' ? (done >= total ? 0 : done) : -1;

    while (pips.childElementCount > total) pips.removeChild(pips.lastElementChild);
    while (pips.childElementCount < total) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      pips.appendChild(pip);
    }
    Array.prototype.forEach.call(pips.children, function (pip, index) {
      pip.classList.toggle('is-done', index < done);
      pip.classList.toggle('is-current', index === current);
    });
    pips.setAttribute('aria-label', done + ' dari ' + total + ' ronde selesai');

    if (state.mode === 'focus') {
      cycleLabel.textContent = 'Ronde ' + (current + 1) + ' dari ' + total;
    } else if (state.mode === 'short') {
      cycleLabel.textContent = 'Istirahat singkat · ' + done + ' dari ' + total + ' ronde selesai';
    } else if (done >= total) {
      cycleLabel.textContent = 'Istirahat panjang · semua ' + total + ' ronde selesai';
    } else {
      cycleLabel.textContent = 'Istirahat panjang';
    }
  }

  function renderControls() {
    let label = 'Mulai';
    if (state.status === 'running') label = 'Jeda';
    else if (state.status === 'paused') label = 'Lanjut';
    if (primaryLabel.textContent !== label) primaryLabel.textContent = label;
    primaryBtn.title = label + ' (Spasi)';
    resetBtn.disabled = state.status === 'idle' && state.remainingMs >= state.totalSec * 1000 - 1;
  }

  function renderCaption() {
    let text;
    if (state.status === 'paused') {
      text = 'Dijeda. Tekan Lanjut untuk meneruskan.';
    } else if (state.status === 'running') {
      if (state.mode === 'focus') text = 'Kerjakan satu hal saja sampai bel berbunyi.';
      else if (state.mode === 'short') text = 'Regangkan badan, minum air, jauhi layar sebentar.';
      else text = 'Istirahat panjang: jalan sebentar dan lepaskan pikiran dari kerjaan.';
    } else if (state.mode === 'focus') {
      text = 'Fokus ' + settings.focusMin + ' menit. Tekan Mulai saat siap.';
    } else if (state.mode === 'short') {
      text = 'Istirahat singkat ' + settings.shortMin + ' menit. Tekan Mulai saat siap.';
    } else {
      text = 'Istirahat panjang ' + settings.longMin + ' menit. Tekan Mulai saat siap.';
    }
    if (caption.textContent !== text) caption.textContent = text;
  }

  function renderTitle() {
    let title = BASE_TITLE;
    if (state.status === 'running') title = clockText() + ' · ' + LABELS[state.mode] + ' · Pomodoro';
    else if (state.status === 'paused') title = 'Dijeda · ' + clockText() + ' · Pomodoro';
    if (document.title !== title) document.title = title;
  }

  function renderStats() {
    const now = new Date();
    const today = Core.summarizeDay(history, Core.dateKey(now));
    todayCount.textContent = String(today.count);
    todayMinutes.textContent = String(today.minutes);
    todaySummary.textContent =
      today.count === 0
        ? 'Belum ada sesi fokus hari ini.'
        : today.count + ' sesi fokus · ' + today.minutes + ' menit';

    const week = Core.lastNDays(history, 7, now);
    const max = Math.max.apply(null, [1].concat(week.map(function (day) { return day.minutes; })));
    const frag = document.createDocumentFragment();
    week.forEach(function (day, index) {
      const li = document.createElement('li');
      li.className = 'week-day';
      if (index === week.length - 1) li.classList.add('is-today');
      if (day.minutes === 0) li.classList.add('is-empty');
      li.title =
        day.weekdayLong + ', ' + day.day + ': ' +
        (day.minutes > 0 ? day.minutes + ' menit fokus dalam ' + day.count + ' sesi' : 'belum ada sesi');

      const wrap = document.createElement('span');
      wrap.className = 'week-bar-wrap';
      const bar = document.createElement('span');
      bar.className = 'week-bar';
      bar.style.height = day.minutes > 0 ? Math.max(8, Math.round((day.minutes / max) * 100)) + '%' : '3px';
      wrap.appendChild(bar);

      const label = document.createElement('span');
      label.className = 'week-label';
      label.appendChild(document.createTextNode(day.weekday));
      const strong = document.createElement('strong');
      strong.textContent = day.minutes > 0 ? String(day.minutes) : '0';
      label.appendChild(strong);

      li.appendChild(wrap);
      li.appendChild(label);
      frag.appendChild(li);
    });
    weekBars.textContent = '';
    weekBars.appendChild(frag);
  }

  function renderAll() {
    root.dataset.mode = state.mode;
    root.dataset.status = state.status;
    dial.classList.toggle('is-idle', state.status === 'idle');
    renderModes();
    renderClock();
    renderRing();
    renderCycle();
    renderControls();
    renderCaption();
    renderTitle();
    renderStats();
  }

  /* ---------- pengumuman & suara ---------- */

  function announce(message) {
    if (!liveRegion) return;
    liveRegion.textContent = '';
    window.setTimeout(function () {
      liveRegion.textContent = message;
    }, 30);
  }

  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
      return audioCtx;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      audioCtx = new AudioCtor();
    } catch (err) {
      audioCtx = null;
    }
    return audioCtx;
  }

  function playChime(kind) {
    const ctx = ensureAudio();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    const now = ctx.currentTime + 0.03;
    const notes =
      kind === 'focusDone'
        ? [{ f: 659.25, t: 0 }, { f: 783.99, t: 0.16 }, { f: 987.77, t: 0.32 }]
        : [{ f: 783.99, t: 0 }, { f: 587.33, t: 0.18 }];
    const duration = 1.7;
    notes.forEach(function (note) {
      const start = now + note.t;
      [[1, 0.18], [2, 0.04]].forEach(function (partial) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = note.f * partial[0];
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(partial[1], start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.05);
      });
    });
  }

  /* ---------- layar tetap menyala ---------- */

  async function requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      if (wakeLock && !wakeLock.released) return;
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', function () {
        wakeLock = null;
      });
    } catch (err) {
      wakeLock = null;
    }
  }

  function releaseWakeLock() {
    const current = wakeLock;
    wakeLock = null;
    if (current) {
      try {
        current.release();
      } catch (err) {
        /* abaikan */
      }
    }
  }

  /* ---------- mesin timer ---------- */

  function startTicking() {
    if (timerId) window.clearInterval(timerId);
    timerId = window.setInterval(tick, TICK_MS);
  }

  function stopTicking() {
    if (timerId) {
      window.clearInterval(timerId);
      timerId = 0;
    }
  }

  function tick() {
    if (state.status !== 'running') return;
    const msLeft = state.endAt - Date.now();
    if (msLeft <= 0) {
      state.remainingMs = 0;
      finishPhase();
      return;
    }
    state.remainingMs = msLeft;
    renderClock();
    renderRing();
    renderTitle();
  }

  function startTimer() {
    if (state.status === 'running') return;
    if (state.status === 'idle' || state.remainingMs <= 0) {
      if (state.remainingMs <= 0) state.remainingMs = state.totalSec * 1000;
    }
    state.endAt = Date.now() + state.remainingMs;
    state.status = 'running';
    ensureAudio();
    requestWakeLock();
    startTicking();
    renderAll();
  }

  function pauseTimer() {
    if (state.status !== 'running') return;
    state.remainingMs = Math.max(0, state.endAt - Date.now());
    state.status = 'paused';
    stopTicking();
    releaseWakeLock();
    renderAll();
  }

  function togglePrimary() {
    if (state.status === 'running') pauseTimer();
    else startTimer();
  }

  function resetPhase() {
    stopTicking();
    releaseWakeLock();
    state.status = 'idle';
    state.remainingMs = state.totalSec * 1000;
    renderAll();
  }

  function applyPhase(mode, cycleDone, totalSec) {
    state.mode = mode;
    state.cycleDone = cycleDone;
    state.totalSec = typeof totalSec === 'number' ? totalSec : Core.durationSeconds(mode, settings);
    state.remainingMs = state.totalSec * 1000;
    state.status = 'idle';
  }

  function finishPhase() {
    stopTicking();
    releaseWakeLock();
    const finished = state.mode;
    const finishedSeconds = state.totalSec;
    const wasFocus = finished === 'focus';

    if (wasFocus) {
      const now = new Date();
      history = Core.addSession(
        history,
        {
          date: Core.dateKey(now),
          minutes: Math.max(1, Math.round(finishedSeconds / 60)),
          at: now.toISOString(),
        },
        MAX_HISTORY
      );
      writeJSON(KEY_HISTORY, history);
    }

    const next = Core.completePhase(finished, state.cycleDone, settings);
    applyPhase(next.mode, next.cycleDone);

    if (settings.sound) playChime(wasFocus ? 'focusDone' : 'breakDone');
    announce(
      wasFocus
        ? 'Sesi fokus selesai. Saatnya ' + LABELS[state.mode].toLowerCase() + '.'
        : 'Istirahat selesai. Saatnya fokus lagi.'
    );

    const auto = wasFocus ? settings.autoStartBreaks : settings.autoStartFocus;
    renderAll();
    if (auto) startTimer();
  }

  function skipPhaseAction() {
    stopTicking();
    releaseWakeLock();
    const skipped = state.mode;
    const next = Core.skipPhase(skipped, state.cycleDone, settings);
    applyPhase(next.mode, next.cycleDone);
    const note =
      skipped === 'focus'
        ? 'Ronde fokus dilewati tanpa dihitung. Sekarang ' + LABELS[next.mode].toLowerCase() + '.'
        : 'Istirahat dilewati. Sekarang ' + LABELS[next.mode].toLowerCase() + '.';
    announce(note);
    renderAll();
  }

  function manualSwitch(target) {
    if (!Core.isMode(target) || target === state.mode) return;
    stopTicking();
    releaseWakeLock();
    const next = Core.switchMode(target, state.mode, state.cycleDone, settings);
    applyPhase(next.mode, next.cycleDone);
    announce('Beralih ke ' + LABELS[next.mode].toLowerCase() + '.');
    renderAll();
  }

  function saveSettings() {
    writeJSON(KEY_SETTINGS, settings);
  }

  function applySettings(next) {
    settings = next;
    if (state.mode === 'long') {
      state.cycleDone = settings.roundsBeforeLong;
    } else {
      state.cycleDone = Math.min(state.cycleDone, settings.roundsBeforeLong - 1);
    }
    if (state.status === 'idle') {
      state.totalSec = Core.durationSeconds(state.mode, settings);
      state.remainingMs = state.totalSec * 1000;
    }
    renderAll();
  }

  /* ---------- tema ---------- */

  function applyTheme(theme) {
    const dark = theme === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    themeBtn.setAttribute('aria-label', dark ? 'Ganti ke tema terang' : 'Ganti ke tema gelap');
    themeBtn.title = dark ? 'Tema terang' : 'Tema gelap';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#17140f' : '#f7f2ea');
  }

  /* ---------- dialog pengaturan ---------- */

  function hideSettingsError() {
    settingsError.hidden = true;
    settingsError.textContent = '';
  }

  function showSettingsError(message) {
    settingsError.textContent = message;
    settingsError.hidden = false;
  }

  function fillSettingsForm(source) {
    FIELDS.forEach(function (field) {
      field.input.value = String(source[field.key]);
      field.input.setAttribute('aria-invalid', 'false');
    });
    autoBreaksInput.checked = Boolean(source.autoStartBreaks);
    autoFocusInput.checked = Boolean(source.autoStartFocus);
    soundInput.checked = Boolean(source.sound);
  }

  function openSettings() {
    fillSettingsForm(settings);
    hideSettingsError();
    if (typeof settingsDialog.showModal === 'function') settingsDialog.showModal();
    else settingsDialog.setAttribute('open', '');
  }

  function closeSettings() {
    if (typeof settingsDialog.close === 'function' && settingsDialog.open) settingsDialog.close();
    else settingsDialog.removeAttribute('open');
  }

  function validateSettingsForm() {
    const raw = {};
    let firstInvalid = null;
    let message = '';
    FIELDS.forEach(function (field) {
      const bound = Core.LIMITS[field.key];
      const text = field.input.value.trim();
      const value = Number(text);
      const valid =
        text !== '' &&
        Number.isFinite(value) &&
        Number.isInteger(value) &&
        value >= bound.min &&
        value <= bound.max;
      field.input.setAttribute('aria-invalid', valid ? 'false' : 'true');
      if (!valid && !firstInvalid) {
        firstInvalid = field.input;
        message = field.label + ' harus bilangan bulat ' + bound.min + '–' + bound.max + ' ' + field.unit + '.';
      }
      raw[field.key] = valid ? value : bound.fallback;
    });
    raw.autoStartBreaks = autoBreaksInput.checked;
    raw.autoStartFocus = autoFocusInput.checked;
    raw.sound = soundInput.checked;
    return { ok: !firstInvalid, firstInvalid: firstInvalid, message: message, raw: raw };
  }

  function handleSettingsSubmit(event) {
    event.preventDefault();
    const result = validateSettingsForm();
    if (!result.ok) {
      showSettingsError(result.message);
      if (result.firstInvalid) result.firstInvalid.focus();
      return;
    }
    const next = Core.normalizeSettings(result.raw);
    applySettings(next);
    saveSettings();
    closeSettings();
    announce('Pengaturan disimpan.');
  }

  /* ---------- statistik ---------- */

  /* ---------- event ---------- */

  primaryBtn.addEventListener('click', togglePrimary);
  resetBtn.addEventListener('click', function () {
    if (!resetBtn.disabled) resetPhase();
  });
  skipBtn.addEventListener('click', skipPhaseAction);

  tabButtons.forEach(function (tab) {
    tab.addEventListener('click', function () {
      manualSwitch(tab.dataset.mode);
    });
  });

  tabsWrap.addEventListener('keydown', function (event) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    const currentIndex = tabButtons.indexOf(document.activeElement);
    let nextIndex = currentIndex === -1 ? 0 : currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (nextIndex + 1) % tabButtons.length;
    else if (event.key === 'ArrowLeft') nextIndex = (nextIndex - 1 + tabButtons.length) % tabButtons.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabButtons.length - 1;
    const nextTab = tabButtons[nextIndex];
    nextTab.focus();
    manualSwitch(nextTab.dataset.mode);
  });

  themeBtn.addEventListener('click', function () {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      window.localStorage.setItem(KEY_THEME, next);
    } catch (err) {
      /* abaikan */
    }
  });

  settingsBtn.addEventListener('click', openSettings);
  $('settingsCloseBtn').addEventListener('click', closeSettings);
  $('cancelSettingsBtn').addEventListener('click', closeSettings);
  settingsForm.addEventListener('submit', handleSettingsSubmit);
  $('resetSettingsBtn').addEventListener('click', function () {
    fillSettingsForm(Core.DEFAULT_SETTINGS);
    hideSettingsError();
  });
  settingsDialog.addEventListener('click', function (event) {
    if (event.target === settingsDialog) closeSettings();
  });

  Array.prototype.forEach.call(document.querySelectorAll('.stepper-btn'), function (button) {
    button.addEventListener('click', function () {
      const input = $(button.dataset.target);
      const field = FIELDS.filter(function (item) { return item.input === input; })[0];
      if (!field) return;
      const bound = Core.LIMITS[field.key];
      const parsed = Number(input.value.trim());
      const base = Number.isFinite(parsed) ? Math.round(parsed) : settings[field.key];
      const step = Number(button.dataset.step) || 0;
      const stepped = Math.min(bound.max, Math.max(bound.min, base + step));
      input.value = String(stepped);
      input.setAttribute('aria-invalid', 'false');
      hideSettingsError();
      input.focus();
    });
  });

  FIELDS.forEach(function (field) {
    field.input.addEventListener('input', function () {
      field.input.setAttribute('aria-invalid', 'false');
      hideSettingsError();
    });
  });

  window.addEventListener('keydown', function (event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (settingsDialog.open) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest('input, textarea, select, [contenteditable="true"]')) return;

    if (event.key === ' ' || event.key === 'Spacebar') {
      if (target && target.closest('button, a, summary, [role="button"]')) return;
      event.preventDefault();
      togglePrimary();
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'r') {
      if (target && target.closest('a, summary')) return;
      event.preventDefault();
      if (!resetBtn.disabled) resetPhase();
    } else if (key === 's') {
      if (target && target.closest('a, summary')) return;
      event.preventDefault();
      skipPhaseAction();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      tick();
      renderStats();
      if (state.status === 'running') requestWakeLock();
    }
  });

  window.addEventListener('storage', function (event) {
    if (event.key === KEY_SETTINGS) {
      applySettings(Core.normalizeSettings(readJSON(KEY_SETTINGS, null)));
    } else if (event.key === KEY_HISTORY) {
      history = Core.sanitizeHistory(readJSON(KEY_HISTORY, []));
      renderStats();
    } else if (event.key === KEY_THEME) {
      const theme = event.newValue === 'dark' ? 'dark' : 'light';
      applyTheme(theme);
    }
  });

  /* ---------- mulai ---------- */

  ringProgress.style.strokeDasharray = RING_CIRCUMFERENCE + ' ' + RING_CIRCUMFERENCE;
  applyTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
  renderAll();
})();
