import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offsetMinutes, zonedToUtc, daySlots, classify, analyze, makeIcs, googleCalendarUrl, formatOffset } from '../src/tz.js';
import { searchZones, cityName } from '../src/cities.js';
import { serialize, parse } from '../src/state.js';

const people = (...tzs) => tzs.map((tz) => ({ tz, start: 9 * 60, end: 17 * 60 }));

test('offsets follow daylight saving and odd zones', () => {
  assert.equal(offsetMinutes('America/New_York', Date.UTC(2026, 0, 15)), -300);
  assert.equal(offsetMinutes('America/New_York', Date.UTC(2026, 6, 15)), -240);
  assert.equal(offsetMinutes('Australia/Sydney', Date.UTC(2026, 0, 15)), 660);
  assert.equal(offsetMinutes('Australia/Sydney', Date.UTC(2026, 6, 15)), 600);
  assert.equal(offsetMinutes('Asia/Kolkata', Date.UTC(2026, 6, 15)), 330);
  assert.equal(offsetMinutes('Asia/Kathmandu', Date.UTC(2026, 6, 15)), 345);
  assert.equal(formatOffset(330), 'UTC+5:30');
  assert.equal(formatOffset(-300), 'UTC−5');
});

test('wall time → instant', () => {
  assert.equal(zonedToUtc('Asia/Tokyo', 2026, 12, 2, 9), Date.UTC(2026, 11, 2, 0));
  assert.equal(zonedToUtc('America/Los_Angeles', 2026, 7, 4, 12), Date.UTC(2026, 6, 4, 19));
});

test('DST change days are 23 or 25 hours long', () => {
  assert.equal(daySlots('America/New_York', '2026-03-08').length, 23);
  assert.equal(daySlots('America/New_York', '2026-11-01').length, 25);
  assert.equal(daySlots('Europe/London', '2026-03-29').length, 23);
  assert.equal(daySlots('Asia/Tokyo', '2026-03-08').length, 24);
});

test('classification, including overnight shifts', () => {
  assert.equal(classify(10 * 60, 540, 1020), 'work');
  assert.equal(classify(19 * 60, 540, 1020), 'awake');
  assert.equal(classify(3 * 60, 540, 1020), 'sleep');
  assert.equal(classify(23 * 60, 22 * 60, 6 * 60), 'work');
  assert.equal(classify(12 * 60, 22 * 60, 6 * 60), 'awake');
});

test('London + New York overlap is 14:00-17:00 London time in winter', () => {
  const { windows } = analyze(daySlots('Europe/London', '2026-12-02'), people('Europe/London', 'America/New_York'));
  assert.deepEqual(windows[0], { start: 14, end: 17, quality: 'work' });
});

test('London + New York + Tokyo has no shared work hours; least-bad awake hour is found', () => {
  const { windows, rows } = analyze(daySlots('Europe/London', '2026-12-02'), people('Europe/London', 'America/New_York', 'Asia/Tokyo'));
  assert.equal(windows[0].quality, 'awake');
  assert.deepEqual([windows[0].start, windows[0].end], [12, 13]);
  const tokyoAt20 = rows[2][20];
  assert.equal(tokyoAt20.label, '05:00');
  assert.equal(tokyoAt20.dayDelta, 1, 'Tokyo is already on the next day');
});

test('calendar exports', () => {
  const start = Date.UTC(2026, 11, 2, 14);
  const ics = makeIcs({ title: 'Sync; planning, Q1', start, minutes: 30, uid: 'x@overlap' });
  assert.match(ics, /DTSTART:20261202T140000Z\r\nDTEND:20261202T143000Z\r\n/);
  assert.match(ics, /SUMMARY:Sync\\; planning\\, Q1/);
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(googleCalendarUrl({ title: 'Sync', start, minutes: 60 }), /dates=20261202T140000Z%2F20261202T150000Z/);
});

test('city search', () => {
  assert.equal(searchZones('new york')[0].tz, 'America/New_York');
  assert.equal(searchZones('Bangalore')[0].tz, 'Asia/Kolkata');
  assert.equal(searchZones('sao paulo')[0].tz, 'America/Sao_Paulo');
  assert.equal(searchZones('san fran')[0].tz, 'America/Los_Angeles');
  assert.deepEqual(searchZones(''), []);
  assert.equal(cityName('America/Port_of_Spain'), 'Port of Spain');
});

test('share links round-trip and reject junk', () => {
  const state = { date: '2026-12-02', minutes: 30, people: [{ tz: 'Europe/London', start: 540, end: 1020, name: 'Alé & co' }, { tz: 'Asia/Kolkata', start: 600, end: 1140, name: '' }] };
  assert.deepEqual(parse(`#${serialize(state)}`), state);
  const junk = parse('#d=2026-13-45&m=999&p=Mars/Base|540|1020|x,Europe/Paris|-5|99999|y,Europe/Paris|480|960|ok');
  assert.deepEqual(junk, { date: null, minutes: 60, people: [{ tz: 'Europe/Paris', start: 480, end: 960, name: 'ok' }] });
});
