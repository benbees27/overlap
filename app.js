import { daySlots, analyze, partsAt, offsetMinutes, formatOffset, hhmm, isValidZone, makeIcs, googleCalendarUrl } from './src/tz.js';
import { searchZones, cityName } from './src/cities.js';
import { serialize, parse } from './src/state.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const today = () => {
  const p = partsAt(localTz, Date.now());
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
};
const toMin = (v) => {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + m;
};
const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

// ---- state ----
let state = parse(location.hash);
if (!state.people.length) {
  const saved = localStorage.getItem('overlap-plan');
  if (saved) state = parse(saved);
}
if (!state.people.length) {
  const defaults = [localTz, 'America/New_York', 'Europe/London', 'Asia/Tokyo'].filter((tz, i, a) => a.indexOf(tz) === i).slice(0, 3);
  state.people = defaults.map((tz, i) => ({ tz, start: 540, end: 1020, name: i === 0 ? 'You' : '' }));
}
state.date ??= today();
let selected = null;
let title = 'Team sync';

const label = (p) => p.name || cityName(p.tz);

function save() {
  const s = serialize(state);
  history.replaceState(null, '', `#${s}`);
  localStorage.setItem('overlap-plan', s);
}

// ---- rendering ----
function render() {
  $('#date').value = state.date;
  $('#minutes').value = String(state.minutes);
  const slots = daySlots(state.people[0].tz, state.date);
  const { rows, columns, windows } = analyze(slots, state.people);
  const now = Date.now();
  const nowIdx = slots.findIndex((t) => now >= t && now < t + 3_600_000);
  if (selected != null && selected >= slots.length) selected = null;

  // Best times
  const ref = state.people[0];
  const span = (w) => `${rows[0][w.start].label}–${hhmm(partsAt(ref.tz, slots[w.end - 1] + 3_600_000))}`;
  $('#best').innerHTML = windows.length
    ? `<strong>Best:</strong> ${windows
        .slice(0, 3)
        .map((w) => `<button class="chip ${w.quality}" data-slot="${w.start}">${span(w)} ${esc(cityName(ref.tz))} time · ${w.quality === 'work' ? 'everyone working' : 'nobody asleep'}</button>`)
        .join('')}`
    : '<span class="none">No hour where everyone is awake. Try fewer people or different hours.</span>';

  // Grid
  const head = (p, i) => {
    const off = formatOffset(offsetMinutes(p.tz, slots[0]));
    const nowLocal = hhmm(partsAt(p.tz, now));
    return `<th class="person" scope="row">
      <div class="who"><input value="${esc(p.name)}" placeholder="${esc(cityName(p.tz))}" data-name="${i}" aria-label="Name for ${esc(cityName(p.tz))}">
        ${state.people.length > 1 ? `<button class="icon" data-remove="${i}" aria-label="Remove ${esc(label(p))}">×</button>` : ''}</div>
      <div class="where">${esc(cityName(p.tz))} · ${off} · now ${nowLocal}</div>
      <div class="hours">works <input type="time" step="1800" value="${fromMin(p.start)}" data-start="${i}" aria-label="Work start"> – <input type="time" step="1800" value="${fromMin(p.end)}" data-end="${i}" aria-label="Work end"></div>
    </th>`;
  };
  const cell = (c, j) => {
    const [h, m] = c.label.split(':');
    const day = c.dayDelta ? `<small class="day">${c.dayDelta > 0 ? '+' : '−'}${Math.abs(c.dayDelta)}d</small>` : '';
    return `<td class="${c.kind}${j === selected ? ' sel' : ''}${j === nowIdx ? ' now' : ''}" data-slot="${j}" title="${c.weekday} ${c.label}"><span>${Number(h)}${m !== '00' ? `<small>:${m}</small>` : ''}${day}</span></td>`;
  };
  const verdict = columns.map((c, j) => `<td data-slot="${j}" title="${c.allWork ? 'Everyone working' : c.anySleep ? 'Someone is asleep' : 'Everyone awake'}">${c.allWork ? '✓' : c.anySleep ? '' : '~'}</td>`).join('');
  $('#grid').innerHTML =
    rows.map((r, i) => `<tr>${head(state.people[i], i)}${r.map(cell).join('')}</tr>`).join('') +
    `<tr class="verdict"><th class="person">everyone</th>${verdict}</tr>`;

  renderDetail(slots, rows);
  save();
}

function renderDetail(slots, rows) {
  const box = $('#detail');
  if (selected == null) {
    box.hidden = true;
    return;
  }
  const start = slots[selected];
  const end = start + state.minutes * 60_000;
  const lines = state.people.map((p, i) => {
    const s = partsAt(p.tz, start);
    const e = partsAt(p.tz, end);
    const c = rows[i][selected];
    return { text: `${s.weekday} ${hhmm(s)}–${hhmm(e)} ${label(p)}${p.name ? ` (${cityName(p.tz)})` : ''}`, kind: c.kind };
  });
  const words = { work: 'working hours', awake: 'outside work', sleep: 'night time' };
  const description = lines.map((l) => l.text).join('\n');
  box.hidden = false;
  box.innerHTML = `
    <h2>${esc(new Date(start).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: state.people[0].tz }))}</h2>
    <ul>${lines.map((l) => `<li><span>${esc(l.text)}</span><span class="tag ${l.kind}">${words[l.kind]}</span></li>`).join('')}</ul>
    <div class="row">
      <input id="title" value="${esc(title)}" aria-label="Meeting title">
      <button id="copy">Copy times</button>
      <a class="button" target="_blank" rel="noopener" href="${esc(googleCalendarUrl({ title, start, minutes: state.minutes, description }))}">Google Calendar</a>
      <button id="ics" class="ghost">Download .ics</button>
    </div>`;
  $('#title').addEventListener('input', (e) => {
    title = e.target.value || 'Meeting';
  });
  $('#title').addEventListener('change', render);
  $('#copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText(`${title}\n${description}`).catch(() => {});
    $('#copy').textContent = 'Copied ✓';
  });
  $('#ics').addEventListener('click', () => {
    const blob = new Blob([makeIcs({ title, start, minutes: state.minutes, description })], { type: 'text/calendar' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${title.replace(/[^\w -]+/g, '') || 'meeting'}.ics` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
}

// ---- events ----
$('#date').addEventListener('change', (e) => {
  if (e.target.value) state.date = e.target.value;
  selected = null;
  render();
});
$('#minutes').addEventListener('change', (e) => {
  state.minutes = Number(e.target.value);
  render();
});

$('#city').addEventListener('input', (e) => {
  $('#city-options').innerHTML = searchZones(e.target.value)
    .map((z) => `<option value="${esc(z.name)}, ${esc(z.region)}">${esc(formatOffset(offsetMinutes(z.tz, Date.now())))} · ${esc(z.tz)}</option>`)
    .join('');
});
$('#add').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#city').value.trim();
  const query = text.split(',')[0];
  const match = isValidZone(text) && text.includes('/') ? { tz: text } : searchZones(query)[0];
  if (!match) {
    $('#add-error').textContent = `Couldn't find "${text}". Try a nearby big city or an IANA zone like Europe/Berlin.`;
    return;
  }
  if (state.people.length >= 12) {
    $('#add-error').textContent = 'That is a lot of time zones; 12 is the limit.';
    return;
  }
  $('#add-error').textContent = '';
  state.people.push({ tz: match.tz, start: 540, end: 1020, name: '' });
  $('#city').value = '';
  render();
});

$('#grid').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.name != null) state.people[t.dataset.name].name = t.value.slice(0, 40);
  if (t.dataset.start != null && t.value) state.people[t.dataset.start].start = toMin(t.value);
  if (t.dataset.end != null && t.value) state.people[t.dataset.end].end = toMin(t.value);
  render();
});
$('#grid').addEventListener('click', (e) => {
  const remove = e.target.closest('[data-remove]');
  if (remove) {
    state.people.splice(Number(remove.dataset.remove), 1);
    selected = null;
    return render();
  }
  const td = e.target.closest('td[data-slot]');
  if (td) {
    selected = Number(td.dataset.slot);
    render();
    $('#detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
});
$('#best').addEventListener('click', (e) => {
  const chip = e.target.closest('[data-slot]');
  if (chip) {
    selected = Number(chip.dataset.slot);
    render();
  }
});
$('#share').addEventListener('click', async () => {
  await navigator.clipboard.writeText(location.href).catch(() => {});
  $('#share').textContent = 'Link copied ✓';
  setTimeout(() => ($('#share').textContent = 'Copy link'), 2000);
});

render();
