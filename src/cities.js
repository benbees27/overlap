// City → time zone search. Most IANA zones are named after a city ("America/New_York"); the alias
// list covers big cities that share another city's zone (San Francisco → Los Angeles, etc).
const ALIASES = {
  'San Francisco': 'America/Los_Angeles', Seattle: 'America/Los_Angeles', 'San Diego': 'America/Los_Angeles', Portland: 'America/Los_Angeles',
  'Las Vegas': 'America/Los_Angeles', Austin: 'America/Chicago', Dallas: 'America/Chicago', Houston: 'America/Chicago', Minneapolis: 'America/Chicago',
  Boston: 'America/New_York', Washington: 'America/New_York', Miami: 'America/New_York', Atlanta: 'America/New_York', Philadelphia: 'America/New_York',
  Montreal: 'America/Toronto', Ottawa: 'America/Toronto', Calgary: 'America/Edmonton', 'Salt Lake City': 'America/Denver', Phoenix: 'America/Phoenix',
  'Rio de Janeiro': 'America/Sao_Paulo', Mumbai: 'Asia/Kolkata', Delhi: 'Asia/Kolkata', 'New Delhi': 'Asia/Kolkata', Bangalore: 'Asia/Kolkata',
  Bengaluru: 'Asia/Kolkata', Hyderabad: 'Asia/Kolkata', Chennai: 'Asia/Kolkata', Pune: 'Asia/Kolkata', Kolkata: 'Asia/Kolkata',
  Beijing: 'Asia/Shanghai', Shenzhen: 'Asia/Shanghai', Guangzhou: 'Asia/Shanghai', 'Tel Aviv': 'Asia/Jerusalem', 'Abu Dhabi': 'Asia/Dubai',
  'Ho Chi Minh City': 'Asia/Ho_Chi_Minh', Hanoi: 'Asia/Bangkok', Osaka: 'Asia/Tokyo', Kyoto: 'Asia/Tokyo', Busan: 'Asia/Seoul',
  Kyiv: 'Europe/Kyiv', Munich: 'Europe/Berlin', Frankfurt: 'Europe/Berlin', Hamburg: 'Europe/Berlin', Barcelona: 'Europe/Madrid',
  Milan: 'Europe/Rome', Geneva: 'Europe/Zurich', Manchester: 'Europe/London', Edinburgh: 'Europe/London', 'Cape Town': 'Africa/Johannesburg',
  'St Petersburg': 'Europe/Moscow', Brisbane: 'Australia/Brisbane', Canberra: 'Australia/Sydney', Wellington: 'Pacific/Auckland', Hawaii: 'Pacific/Honolulu',
};

let index = null;

export function zoneIndex() {
  if (index) return index;
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const entries = zones
    .filter((tz) => tz.includes('/') && !tz.startsWith('Etc/'))
    .map((tz) => ({ name: tz.split('/').pop().replaceAll('_', ' '), region: tz.split('/')[0], tz }));
  for (const [name, tz] of Object.entries(ALIASES)) entries.push({ name, region: tz.split('/')[0], tz });
  entries.push({ name: 'UTC', region: 'Universal', tz: 'UTC' });
  index = entries.sort((a, b) => a.name.localeCompare(b.name));
  return index;
}

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replaceAll('_', ' ').trim();

/** Best matches first: exact name, then name prefix, then word prefix, then anywhere (incl. IANA id). */
export function searchZones(query, limit = 8) {
  const q = fold(query);
  if (!q) return [];
  const rank = (e) => {
    const n = fold(e.name);
    if (n === q || fold(e.tz) === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.split(' ').some((w) => w.startsWith(q))) return 2;
    if (fold(e.tz).includes(q)) return 3;
    return -1;
  };
  return zoneIndex()
    .map((e) => ({ e, r: rank(e) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.e.name.length - b.e.name.length)
    .slice(0, limit)
    .map((x) => x.e);
}

/** Friendly name for a zone id: "America/New_York" → "New York". */
export const cityName = (tz) => (tz === 'UTC' ? 'UTC' : tz.split('/').pop().replaceAll('_', ' '));
