/*
 * Pomodoro — logika inti yang murni (tanpa DOM).
 * Dimuat sebagai <script> biasa di browser (window.PomodoroCore)
 * dan sebagai modul CommonJS di pengujian Node.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.PomodoroCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Urutan fase dalam satu siklus Pomodoro. */
  const MODES = Object.freeze(['focus', 'short', 'long']);

  /** Batas wajar tiap pengaturan supaya nilai aneh dari localStorage tidak merusak timer. */
  const LIMITS = Object.freeze({
    focusMin: { min: 5, max: 90, fallback: 25 },
    shortMin: { min: 1, max: 30, fallback: 5 },
    longMin: { min: 1, max: 60, fallback: 15 },
    roundsBeforeLong: { min: 2, max: 8, fallback: 4 },
  });

  const DEFAULT_SETTINGS = Object.freeze({
    focusMin: 25,
    shortMin: 5,
    longMin: 15,
    roundsBeforeLong: 4,
    autoStartBreaks: false,
    autoStartFocus: false,
    sound: true,
  });

  function isMode(mode) {
    return MODES.indexOf(mode) !== -1;
  }

  function clampInt(value, min, max, fallback) {
    let n;
    if (typeof value === 'number') {
      n = value;
    } else if (typeof value === 'string' && value.trim() !== '') {
      n = Number(value);
    } else {
      return fallback;
    }
    if (!Number.isFinite(n)) return fallback;
    n = Math.round(n);
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  /**
   * Mengembalikan objek pengaturan yang selalu valid dan lengkap.
   * Nilai di luar batas dijepit ke batas terdekat; nilai rusak jatuh ke bawaan.
   */
  function normalizeSettings(raw) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const key of Object.keys(LIMITS)) {
      const limit = LIMITS[key];
      out[key] = clampInt(input[key], limit.min, limit.max, limit.fallback);
    }
    out.autoStartBreaks =
      typeof input.autoStartBreaks === 'boolean'
        ? input.autoStartBreaks
        : DEFAULT_SETTINGS.autoStartBreaks;
    out.autoStartFocus =
      typeof input.autoStartFocus === 'boolean'
        ? input.autoStartFocus
        : DEFAULT_SETTINGS.autoStartFocus;
    out.sound = typeof input.sound === 'boolean' ? input.sound : DEFAULT_SETTINGS.sound;
    return out;
  }

  function durationMinutes(mode, settings) {
    switch (mode) {
      case 'focus':
        return settings.focusMin;
      case 'short':
        return settings.shortMin;
      case 'long':
        return settings.longMin;
      default:
        throw new RangeError('Mode tidak dikenal: ' + mode);
    }
  }

  function durationSeconds(mode, settings) {
    return durationMinutes(mode, settings) * 60;
  }

  /** "05:00", "00:09", "90:00" — selalu dua digit menit, dibulatkan ke atas. */
  function formatClock(totalSeconds) {
    const safe = Number.isFinite(totalSeconds) ? totalSeconds : 0;
    const total = Math.max(0, Math.ceil(safe));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function normalizeCycleDone(cycleDone, settings) {
    const n = settings.roundsBeforeLong;
    if (!Number.isFinite(cycleDone)) return 0;
    return Math.min(Math.max(0, Math.round(cycleDone)), n);
  }

  /** Nomor ronde fokus yang sedang/akan dikerjakan, berbasis 1. */
  function currentRound(cycleDone, settings) {
    const n = settings.roundsBeforeLong;
    const done = Math.min(normalizeCycleDone(cycleDone, settings), n);
    return done >= n ? 1 : done + 1;
  }

  /**
   * Fase berikutnya setelah sebuah sesi selesai secara wajar (bel berbunyi).
   * - Fokus selesai: catat satu ronde; masuk istirahat panjang bila mencapai target.
   * - Istirahat singkat selesai: kembali fokus dengan ronde yang sama.
   * - Istirahat panjang selesai: mulai siklus baru.
   */
  function completePhase(mode, cycleDone, settings) {
    const n = settings.roundsBeforeLong;
    const done = normalizeCycleDone(cycleDone, settings);
    if (mode === 'focus') {
      const credited = Math.min(done + 1, n);
      return { mode: credited >= n ? 'long' : 'short', cycleDone: credited };
    }
    if (mode === 'short') {
      return { mode: 'focus', cycleDone: Math.min(done, n - 1) };
    }
    if (mode === 'long') {
      return { mode: 'focus', cycleDone: 0 };
    }
    throw new RangeError('Mode tidak dikenal: ' + mode);
  }

  /**
   * Fase berikutnya saat pengguna menekan "Lewati".
   * Fokus yang dilewati tidak mendapat kredit: hitungan ronde tidak bertambah,
   * jadi setelah istirahat kamu mengulang ronde yang sama.
   */
  function skipPhase(mode, cycleDone, settings) {
    const n = settings.roundsBeforeLong;
    const done = normalizeCycleDone(cycleDone, settings);
    if (mode === 'focus') {
      return { mode: 'short', cycleDone: Math.min(done, n - 1) };
    }
    if (mode === 'short') {
      return { mode: 'focus', cycleDone: Math.min(done, n - 1) };
    }
    if (mode === 'long') {
      return { mode: 'focus', cycleDone: 0 };
    }
    throw new RangeError('Mode tidak dikenal: ' + mode);
  }

  /**
   * Pindah fase lewat tab secara manual. Keluar dari istirahat panjang
   * menutup siklus (hitungan ronde kembali ke nol). Pindah ke fokus dari
   * istirahat singkat melanjutkan ke ronde berikutnya.
   */
  function switchMode(target, currentMode, cycleDone, settings) {
    if (!isMode(target)) throw new RangeError('Mode tidak dikenal: ' + target);
    const n = settings.roundsBeforeLong;
    const done = normalizeCycleDone(cycleDone, settings);
    const leavingLong = currentMode === 'long' && target !== 'long';
    const baseDone = leavingLong ? 0 : done;
    if (target === 'focus') {
      return { mode: 'focus', cycleDone: Math.min(baseDone, n - 1) };
    }
    return { mode: target, cycleDone: Math.min(baseDone, n) };
  }

  /* ---------- Tanggal & riwayat (zona waktu lokal) ---------- */

  const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /** Kunci tanggal lokal "YYYY-MM-DD". */
  function dateKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function isDateKey(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  }

  function isValidRecord(record) {
    return Boolean(
      record &&
        typeof record === 'object' &&
        isDateKey(record.date) &&
        typeof record.minutes === 'number' &&
        Number.isFinite(record.minutes) &&
        record.minutes > 0
    );
  }

  function cleanRecord(record) {
    return {
      date: record.date,
      minutes: Math.max(1, Math.round(record.minutes)),
      at: typeof record.at === 'string' ? record.at : '',
    };
  }

  /** Menyaring riwayat yang rusak dan menyeragamkan bentuknya. */
  function sanitizeHistory(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      if (isValidRecord(item)) out.push(cleanRecord(item));
    }
    return out;
  }

  /** Menambah satu sesi fokus tanpa mengubah array lama; memangkas entri tertua bila melebihi batas. */
  function addSession(history, record, maxEntries) {
    const limit = Number.isInteger(maxEntries) && maxEntries > 0 ? maxEntries : 400;
    const base = sanitizeHistory(history);
    if (!isValidRecord(record)) return base;
    const entry = cleanRecord(record);
    const next = base.concat([entry]);
    return next.length > limit ? next.slice(next.length - limit) : next;
  }

  function summarizeDay(history, dayKeyValue) {
    let count = 0;
    let minutes = 0;
    for (const session of sanitizeHistory(history)) {
      if (session.date === dayKeyValue) {
        count += 1;
        minutes += session.minutes;
      }
    }
    return { count: count, minutes: minutes };
  }

  /** n hari terakhir (terlama → hari ini), lengkap dengan nama hari untuk grafik mingguan. */
  function lastNDays(history, n, today) {
    const count = Math.max(1, Math.round(Number(n)) || 7);
    const end = today instanceof Date ? today : new Date();
    const totals = new Map();
    for (const session of sanitizeHistory(history)) {
      const prev = totals.get(session.date) || { count: 0, minutes: 0 };
      totals.set(session.date, {
        count: prev.count + 1,
        minutes: prev.minutes + session.minutes,
      });
    }
    const days = [];
    for (let offset = count - 1; offset >= 0; offset -= 1) {
      const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - offset);
      const key = dateKey(d);
      const agg = totals.get(key) || { count: 0, minutes: 0 };
      days.push({
        key: key,
        day: d.getDate(),
        weekday: DAY_SHORT[d.getDay()],
        weekdayLong: DAY_NAMES[d.getDay()],
        count: agg.count,
        minutes: agg.minutes,
      });
    }
    return days;
  }

  return {
    MODES: MODES,
    LIMITS: LIMITS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    isMode: isMode,
    normalizeSettings: normalizeSettings,
    durationMinutes: durationMinutes,
    durationSeconds: durationSeconds,
    formatClock: formatClock,
    currentRound: currentRound,
    completePhase: completePhase,
    skipPhase: skipPhase,
    switchMode: switchMode,
    dateKey: dateKey,
    sanitizeHistory: sanitizeHistory,
    addSession: addSession,
    summarizeDay: summarizeDay,
    lastNDays: lastNDays,
  };
});
