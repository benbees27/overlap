// Time zone math on top of Intl (the browser's built-in IANA database), so daylight saving,
// half-hour zones (India, Newfoundland) and 45-minute zones (Nepal) are all handled correctly.

const formatters = new Map();
function formatter(tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short',
    });
    formatters.set(tz, f);
  }
  return f;
}

export function isValidZone(tz) {
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock fields for instant `ms` in zone `tz`. */
export function partsAt(tz, ms) {
  const p = Object.fromEntries(formatter(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour % 24, minute: +p.minute, weekday: p.weekday };
}

/** UTC offset of `tz` at instant `ms`, in minutes (e.g. +330 for India, -240 for New York in summer). */
export function offsetMinutes(tz, ms) {
  const p = partsAt(tz, ms);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((wall - Math.floor(ms / 60_000) * 60_000) / 60_000);
}

/** The instant when the wall clock in `tz` reads y-m-d h:min (two passes settle DST edges). */
export function zonedToUtc(tz, y, m, d, h = 0, min = 0) {
  const wall = Date.UTC(y, m - 1, d, h, min);
  let ms = wall - offsetMinutes(tz, wall) * 60_000;
  ms = wall - offsetMinutes(tz, ms) * 60_000;
  return ms;
}

export function formatOffset(minutes) {
  const sign = minutes < 0 ? '−' : '+';
  const a = Math.abs(minutes);
  return `UTC${sign}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''}`;
}

const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (p) => `${pad(p.hour)}:${pad(p.minute)}`;

/**
 * Hourly slots covering one calendar day in the reference zone. DST days really are 23 or 25
 * hours long, and the result reflects that.
 */
export function daySlots(refTz, dateStr, stepMinutes = 60) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const start = zonedToUtc(refTz, y, m, d);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const end = zonedToUtc(refTz, next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
  const slots = [];
  for (let t = start; t < end; t += stepMinutes * 60_000) slots.push(t);
  return slots;
}

const AWAKE = [7 * 60, 22 * 60];

/** 'work' inside working hours, 'awake' outside them but 07:00-22:00, 'sleep' otherwise. */
export function classify(minuteOfDay, workStart, workEnd) {
  const inRange = (t, a, b) => (a <= b ? t >= a && t < b : t >= a || t < b); // b < a = overnight shift
  if (inRange(minuteOfDay, workStart, workEnd)) return 'work';
  return inRange(minuteOfDay, AWAKE[0], AWAKE[1]) ? 'awake' : 'sleep';
}

const dayNumber = (p) => Date.UTC(p.year, p.month - 1, p.day) / 86_400_000;

/**
 * @param {number[]} slots UTC instants
 * @param {{tz: string, start: number, end: number}[]} people working hours in minutes of the day
 */
export function analyze(slots, people) {
  const ref = people[0]?.tz;
  const rows = people.map((person) =>
    slots.map((ms) => {
      const p = partsAt(person.tz, ms);
      const r = partsAt(ref, ms);
      return { ms, label: hhmm(p), hour: p.hour, dayDelta: dayNumber(p) - dayNumber(r), weekday: p.weekday, kind: classify(p.hour * 60 + p.minute, person.start, person.end) };
    }),
  );
  const columns = slots.map((ms, i) => {
    const kinds = rows.map((r) => r[i].kind);
    return {
      ms,
      allWork: kinds.every((k) => k === 'work'),
      anySleep: kinds.includes('sleep'),
      score: kinds.reduce((s, k) => s + (k === 'work' ? 2 : k === 'awake' ? 1 : 0), 0),
    };
  });
  return { rows, columns, windows: bestWindows(columns) };
}

/** Contiguous runs where everyone is working; if there are none, runs where nobody is asleep. */
export function bestWindows(columns) {
  const runs = (pred) => {
    const out = [];
    let start = -1;
    columns.forEach((c, i) => {
      if (pred(c) && start < 0) start = i;
      if (!pred(c) && start >= 0) {
        out.push({ start, end: i });
        start = -1;
      }
    });
    if (start >= 0) out.push({ start, end: columns.length });
    return out;
  };
  const work = runs((c) => c.allWork).map((w) => ({ ...w, quality: 'work' }));
  if (work.length) return work.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const score = (w) => columns.slice(w.start, w.end).reduce((s, c) => s + c.score, 0) / (w.end - w.start);
  return runs((c) => !c.anySleep)
    .map((w) => ({ ...w, quality: 'awake' }))
    .sort((a, b) => score(b) - score(a) || b.end - b.start - (a.end - a.start));
}

// ---- calendar export ----
const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

export function makeIcs({ title, start, minutes, description = '', uid = `${start}-${Math.random().toString(36).slice(2)}@overlap` }) {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//overlap//meeting planner//EN', 'BEGIN:VEVENT',
    `UID:${uid}`, `DTSTAMP:${icsDate(Date.now())}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(start + minutes * 60_000)}`,
    `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(description)}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

export function googleCalendarUrl({ title, start, minutes, description = '' }) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${icsDate(start)}/${icsDate(start + minutes * 60_000)}`, details: description });
  return `https://calendar.google.com/calendar/render?${q}`;
}
