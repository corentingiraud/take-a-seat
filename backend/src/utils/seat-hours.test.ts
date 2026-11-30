import { test } from 'node:test';
import assert from 'node:assert/strict';

import { availableSeatHours, daysBetween, parisToUtc } from './seat-hours.ts';

test('parisToUtc handles winter and summer offsets', () => {
  assert.equal(new Date(parisToUtc('2026-11-02', '09:00')).toISOString(), '2026-11-02T08:00:00.000Z');
  assert.equal(new Date(parisToUtc('2026-07-01', '09:00')).toISOString(), '2026-07-01T07:00:00.000Z');
});

test('daysBetween includes both bounds and crosses months', () => {
  assert.deepEqual(daysBetween('2026-11-29', '2026-12-01'), ['2026-11-29', '2026-11-30', '2026-12-01']);
});

const weekdays = { monday: [{ start: '09:00', end: '17:00' }], tuesday: [{ start: '09:00', end: '17:00' }] };
const av = (startDate: string, endDate: string, numberOfSeats: number) => ({
  startDate,
  endDate,
  weeklyAvailabilities: weekdays,
  numberOfSeats,
});

// 2026-11-02 is a Monday, 2026-11-03 a Tuesday, 2026-11-04 a Wednesday.
const days = daysBetween('2026-11-02', '2026-11-04');

test('counts weekly slots times seats', () => {
  assert.equal(availableSeatHours([av('2026-01-01', '2026-12-31', 2)], [], days), 32);
});

test('overlapping availabilities: the first one wins, no double count', () => {
  assert.equal(
    availableSeatHours([av('2026-01-01', '2026-12-31', 2), av('2026-11-01', '2026-11-30', 5)], [], days),
    32,
  );
});

test('closures are subtracted', () => {
  const closure = { start: parisToUtc('2026-11-02', '00:00'), end: parisToUtc('2026-11-03', '00:00') };
  assert.equal(availableSeatHours([av('2026-01-01', '2026-12-31', 2)], [closure], days), 16);
  const halfDay = { start: parisToUtc('2026-11-03', '13:00'), end: parisToUtc('2026-11-03', '20:00') };
  assert.equal(availableSeatHours([av('2026-01-01', '2026-12-31', 2)], [halfDay], days), 24);
});
