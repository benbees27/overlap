// Shareable state lives in the URL hash, so a link is the whole plan (no server, no accounts):
//   #d=2026-12-02&m=60&p=Europe/London|540|1020|Alice,America/New_York|540|1020|Bob
import { isValidZone } from './tz.js';

const MAX_PEOPLE = 12;

export function serialize({ date, minutes, people }) {
  const p = people.map((x) => [x.tz, x.start, x.end, x.name ?? ''].map((v) => encodeURIComponent(v).replaceAll('%2F', '/')).join('|')).join(',');
  return `d=${date}&m=${minutes}&p=${p}`;
}

/** Parse a hash; anything invalid is dropped rather than trusted. */
export function parse(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const out = { date: null, minutes: 60, people: [] };
  const d = params.get('d');
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))) out.date = d;
  const m = Number(params.get('m'));
  if ([15, 30, 45, 60, 90, 120].includes(m)) out.minutes = m;
  for (const chunk of (params.get('p') ?? '').split(',').filter(Boolean).slice(0, MAX_PEOPLE)) {
    const [tz, start, end, name = ''] = chunk.split('|').map((s) => decodeURIComponent(s));
    const [s, e] = [Number(start), Number(end)];
    const okMinute = (n) => Number.isInteger(n) && n >= 0 && n < 1440;
    if (!isValidZone(tz) || !okMinute(s) || !okMinute(e)) continue;
    out.people.push({ tz, start: s, end: e, name: name.slice(0, 40) });
  }
  return out;
}
