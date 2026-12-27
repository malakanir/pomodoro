'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../timer.js');

test('normalizeSettings: mengisi nilai bawaan untuk masukan kosong/rusak', () => {
  const s = Core.normalizeSettings(null);
  assert.deepEqual(s, Core.DEFAULT_SETTINGS);
  assert.deepEqual(Core.normalizeSettings('bukan objek'), Core.DEFAULT_SETTINGS);
  assert.deepEqual(Core.normalizeSettings({ focusMin: 'abc', sound: 'ya' }), Core.DEFAULT_SETTINGS);
});

test('normalizeSettings: menjepit nilai ke batas dan membulatkan', () => {
  const low = Core.normalizeSettings({
    focusMin: 1,
    shortMin: 0,
    longMin: -5,
    roundsBeforeLong: 1,
  });
  assert.equal(low.focusMin, Core.LIMITS.focusMin.min);
  assert.equal(low.shortMin, Core.LIMITS.shortMin.min);
  assert.equal(low.longMin, Core.LIMITS.longMin.min);
  assert.equal(low.roundsBeforeLong, Core.LIMITS.roundsBeforeLong.min);

  const high = Core.normalizeSettings({
    focusMin: 999,
    shortMin: 999,
    longMin: 999,
    roundsBeforeLong: 99,
  });
  assert.equal(high.focusMin, Core.LIMITS.focusMin.max);
  assert.equal(high.shortMin, Core.LIMITS.shortMin.max);
  assert.equal(high.longMin, Core.LIMITS.longMin.max);
  assert.equal(high.roundsBeforeLong, Core.LIMITS.roundsBeforeLong.max);

  const rounded = Core.normalizeSettings({ focusMin: 25.6, shortMin: '7', longMin: 15.2, roundsBeforeLong: '3' });
  assert.equal(rounded.focusMin, 26);
  assert.equal(rounded.shortMin, 7);
  assert.equal(rounded.longMin, 15);
  assert.equal(rounded.roundsBeforeLong, 3);
});

test('durationSeconds: mengikuti pengaturan per mode', () => {
  const s = Core.normalizeSettings({ focusMin: 30, shortMin: 5, longMin: 20 });
  assert.equal(Core.durationSeconds('focus', s), 1800);
  assert.equal(Core.durationSeconds('short', s), 300);
  assert.equal(Core.durationSeconds('long', s), 1200);
  assert.throws(() => Core.durationSeconds('tidur', s), RangeError);
});

test('formatClock: selalu dua digit dan dibulatkan ke atas', () => {
  assert.equal(Core.formatClock(0), '00:00');
  assert.equal(Core.formatClock(-10), '00:00');
  assert.equal(Core.formatClock(1), '00:01');
  assert.equal(Core.formatClock(59), '00:59');
  assert.equal(Core.formatClock(59.01), '01:00');
  assert.equal(Core.formatClock(60), '01:00');
  assert.equal(Core.formatClock(65), '01:05');
  assert.equal(Core.formatClock(300), '05:00');
  assert.equal(Core.formatClock(1500), '25:00');
  assert.equal(Core.formatClock(5400), '90:00');
});

test('currentRound: berbasis 1 dan kembali ke 1 setelah siklus penuh', () => {
  const s = Core.normalizeSettings({ roundsBeforeLong: 4 });
  assert.equal(Core.currentRound(0, s), 1);
  assert.equal(Core.currentRound(1, s), 2);
  assert.equal(Core.currentRound(3, s), 4);
  assert.equal(Core.currentRound(4, s), 1);
  assert.equal(Core.currentRound(NaN, s), 1);
  assert.equal(Core.currentRound(-2, s), 1);
  assert.equal(Core.currentRound(99, s), 1);
});

test('completePhase: fokus menambah ronde dan memilih istirahat yang tepat', () => {
  const s = Core.normalizeSettings({ roundsBeforeLong: 4 });
  assert.deepEqual(Core.completePhase('focus', 0, s), { mode: 'short', cycleDone: 1 });
  assert.deepEqual(Core.completePhase('focus', 2, s), { mode: 'short', cycleDone: 3 });
  assert.deepEqual(Core.completePhase('focus', 3, s), { mode: 'long', cycleDone: 4 });
  assert.deepEqual(Core.completePhase('short', 2, s), { mode: 'focus', cycleDone: 2 });
  assert.deepEqual(Core.completePhase('long', 4, s), { mode: 'focus', cycleDone: 0 });
});

test('completePhase: siklus dengan dua ronde', () => {
  const s = Core.normalizeSettings({ roundsBeforeLong: 2 });
  assert.deepEqual(Core.completePhase('focus', 0, s), { mode: 'short', cycleDone: 1 });
  assert.deepEqual(Core.completePhase('focus', 1, s), { mode: 'long', cycleDone: 2 });
  assert.deepEqual(Core.completePhase('long', 2, s), { mode: 'focus', cycleDone: 0 });
});

test('skipPhase: fokus yang dilewati tidak dihitung sebagai ronde', () => {
  const s = Core.normalizeSettings({ roundsBeforeLong: 4 });
  assert.deepEqual(Core.skipPhase('focus', 0, s), { mode: 'short', cycleDone: 0 });
  assert.deepEqual(Core.skipPhase('focus', 2, s), { mode: 'short', cycleDone: 2 });
  assert.deepEqual(Core.skipPhase('short', 2, s), { mode: 'focus', cycleDone: 2 });
  assert.deepEqual(Core.skipPhase('long', 4, s), { mode: 'focus', cycleDone: 0 });
});

test('switchMode: manual pindah tab dan meninggalkan istirahat panjang', () => {
  const s = Core.normalizeSettings({ roundsBeforeLong: 4 });
  assert.deepEqual(Core.switchMode('short', 'focus', 1, s), { mode: 'short', cycleDone: 1 });
  assert.deepEqual(Core.switchMode('long', 'focus', 2, s), { mode: 'long', cycleDone: 2 });
  assert.deepEqual(Core.switchMode('focus', 'short', 2, s), { mode: 'focus', cycleDone: 2 });
  assert.deepEqual(Core.switchMode('focus', 'long', 4, s), { mode: 'focus', cycleDone: 0 });
  assert.deepEqual(Core.switchMode('short', 'long', 4, s), { mode: 'short', cycleDone: 0 });
  assert.throws(() => Core.switchMode('x', 'focus', 0, s), RangeError);
});

test('dateKey: memakai tanggal lokal', () => {
  assert.equal(Core.dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(Core.dateKey(new Date(2026, 11, 31, 0, 1)), '2026-12-31');
  assert.equal(Core.dateKey(new Date(2027, 0, 1)), '2027-01-01');
});

test('sanitizeHistory: menyaring entri rusak dan menyeragamkan bentuk', () => {
  const clean = Core.sanitizeHistory([
    { date: '2026-12-28', minutes: 25.4, at: '2026-12-28T01:00:00.000Z' },
    { date: '2026-12-28', minutes: 0.4 },
    { date: 'bukan-tanggal', minutes: 25 },
    { date: '2026-12-27', minutes: -3 },
    { date: '2026-12-27', minutes: '25' },
    null,
    'teks',
  ]);
  assert.equal(clean.length, 2);
  assert.deepEqual(clean[0], { date: '2026-12-28', minutes: 25, at: '2026-12-28T01:00:00.000Z' });
  assert.deepEqual(clean[1], { date: '2026-12-28', minutes: 1, at: '' });
  assert.deepEqual(Core.sanitizeHistory(undefined), []);
  assert.deepEqual(Core.sanitizeHistory('rusak'), []);
});

test('addSession: menambah tanpa memutasi dan memangkas entri tertua', () => {
  const original = [{ date: '2026-12-26', minutes: 25 }];
  const added = Core.addSession(original, { date: '2026-12-27', minutes: 25 });
  assert.equal(original.length, 1);
  assert.equal(added.length, 2);
  assert.equal(added[1].date, '2026-12-27');

  const invalid = Core.addSession(original, { date: '2026-12-27', minutes: 0 });
  assert.equal(invalid.length, 1);

  const capped = Core.addSession(
    [
      { date: '2026-12-01', minutes: 25 },
      { date: '2026-12-02', minutes: 25 },
      { date: '2026-12-03', minutes: 25 },
    ],
    { date: '2026-12-04', minutes: 25 },
    3
  );
  assert.deepEqual(
    capped.map((r) => r.date),
    ['2026-12-02', '2026-12-03', '2026-12-04']
  );
});

test('summarizeDay: menjumlahkan sesi pada satu tanggal', () => {
  const history = [
    { date: '2026-12-27', minutes: 25 },
    { date: '2026-12-28', minutes: 25 },
    { date: '2026-12-28', minutes: 15 },
  ];
  assert.deepEqual(Core.summarizeDay(history, '2026-12-28'), { count: 2, minutes: 40 });
  assert.deepEqual(Core.summarizeDay(history, '2026-12-29'), { count: 0, minutes: 0 });
});

test('lastNDays: tujuh hari berurutan dengan agregasi dan nama hari', () => {
  const today = new Date(2026, 11, 28, 10, 0);
  const history = [
    { date: '2026-12-22', minutes: 25 },
    { date: '2026-12-28', minutes: 25 },
    { date: '2026-12-28', minutes: 50 },
    { date: '2026-12-21', minutes: 99 },
  ];
  const week = Core.lastNDays(history, 7, today);
  assert.equal(week.length, 7);
  assert.equal(week[0].key, '2026-12-22');
  assert.equal(week[6].key, '2026-12-28');
  assert.deepEqual({ count: week[6].count, minutes: week[6].minutes }, { count: 2, minutes: 75 });
  assert.deepEqual({ count: week[0].count, minutes: week[0].minutes }, { count: 1, minutes: 25 });
  assert.deepEqual({ count: week[1].count, minutes: week[1].minutes }, { count: 0, minutes: 0 });
  // 2026-12-28 adalah hari Senin.
  assert.equal(week[6].weekday, 'Sen');
  assert.equal(week[6].weekdayLong, 'Senin');
  assert.equal(week[6].day, 28);
});

test('lastNDays: melintasi pergantian tahun', () => {
  const week = Core.lastNDays([], 7, new Date(2026, 0, 2));
  assert.deepEqual(
    week.map((d) => d.key),
    [
      '2025-12-27',
      '2025-12-28',
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
    ]
  );
});
