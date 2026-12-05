export const WEEKDAYS = [
  { value: '0', short: 'Dom', label: 'Domingo', prep: 'no Domingo' },
  { value: '1', short: 'Seg', label: 'Segunda-feira', prep: 'na Segunda' },
  { value: '2', short: 'Ter', label: 'Terça-feira', prep: 'na Terça' },
  { value: '3', short: 'Qua', label: 'Quarta-feira', prep: 'na Quarta' },
  { value: '4', short: 'Qui', label: 'Quinta-feira', prep: 'na Quinta' },
  { value: '5', short: 'Sex', label: 'Sexta-feira', prep: 'na Sexta' },
  { value: '6', short: 'Sáb', label: 'Sábado', prep: 'no Sábado' },
];

const DAY_TOKEN_TO_INDEX = {
  dom: 0,
  domingo: 0,
  seg: 1,
  segunda: 1,
  'segunda-feira': 1,
  ter: 2,
  terca: 2,
  'terca-feira': 2,
  qua: 3,
  quarta: 3,
  'quarta-feira': 3,
  qui: 4,
  quinta: 4,
  'quinta-feira': 4,
  sex: 5,
  sexta: 5,
  'sexta-feira': 5,
  sab: 6,
  sabado: 6,
};

function stripAccents(str = '') {
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const DAY_PATTERN =
  '(?:domingo|segunda-feira|terca-feira|quarta-feira|quinta-feira|sexta-feira|segunda|terca|quarta|quinta|sexta|sabado|dom|seg|ter|qua|qui|sex|sab)';

function expandRange(startIdx, endIdx) {
  const days = [];
  let cur = startIdx;
  for (let steps = 0; steps < 7; steps++) {
    days.push(cur);
    if (cur === endIdx) break;
    cur = (cur + 1) % 7;
  }
  return days;
}

/**
 * Parses a Portuguese Duo Gourmet schedule string such as:
 *   "Ter a Qui: 19h–23h · Sáb: 18h–23h30"
 *   "Ter, Qua, Qui e Dom: 18h–22h30 · Sáb: 11h30–15h30"
 * Returns a Map<dayIndex (0..6), string (hours for that day)>.
 */
export function parseDuoScheduleByDay(schedule = '') {
  const result = new Map();
  if (!schedule || !String(schedule).trim()) return result;

  const segments = String(schedule)
    .split(/[·|;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const rangeRegex = new RegExp(`\\b(${DAY_PATTERN})\\s*(?:a|ate|[–—-])\\s*(${DAY_PATTERN})\\b`, 'gi');
  const singleRegex = new RegExp(`\\b(${DAY_PATTERN})\\b`, 'gi');

  for (const segment of segments) {
    const colonIdx = segment.indexOf(':');
    const dayPartRaw = colonIdx >= 0 ? segment.slice(0, colonIdx) : segment;
    const hoursPart = colonIdx >= 0 ? segment.slice(colonIdx + 1).trim() : segment;
    const normDayPart = stripAccents(dayPartRaw);

    if (/\btodos os dias\b|\bdiariamente\b/.test(normDayPart)) {
      for (let d = 0; d < 7; d++) {
        result.set(d, hoursPart || 'Disponível');
      }
      continue;
    }

    const matchedDays = new Set();

    // 1. Expand ranges like "seg a qui", "qua–sab"
    let m;
    rangeRegex.lastIndex = 0;
    const withoutRanges = normDayPart.replace(rangeRegex, (_, d1, d2) => {
      const i1 = DAY_TOKEN_TO_INDEX[d1.toLowerCase()];
      const i2 = DAY_TOKEN_TO_INDEX[d2.toLowerCase()];
      if (i1 !== undefined && i2 !== undefined) {
        expandRange(i1, i2).forEach((d) => matchedDays.add(d));
      }
      return ' ';
    });

    // 2. Match remaining individual day tokens
    singleRegex.lastIndex = 0;
    while ((m = singleRegex.exec(withoutRanges)) !== null) {
      const idx = DAY_TOKEN_TO_INDEX[m[1].toLowerCase()];
      if (idx !== undefined) matchedDays.add(idx);
    }

    matchedDays.forEach((d) => {
      const existing = result.get(d);
      result.set(d, existing && hoursPart && existing !== hoursPart ? `${existing} / ${hoursPart}` : hoursPart || 'Disponível');
    });
  }

  return result;
}

/**
 * Checks whether a place accepts Duo Gourmet on a specific weekday ('ALL' or '0'..'6').
 */
export function hasDuoGourmetOnDay(place, dayValue = 'ALL') {
  if (!place || !place.duoGourmet) return false;
  if (dayValue === 'ALL' || dayValue === '' || dayValue === null || dayValue === undefined) {
    return true;
  }
  const dayIdx = Number(dayValue);
  if (!Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx > 6) return true;

  const scheduleMap = parseDuoScheduleByDay(place.duoGourmetSchedule);
  // If no structured days were entered by the user yet, don't falsely hide it when schedule is empty
  if (scheduleMap.size === 0) {
    return !String(place.duoGourmetSchedule || '').trim();
  }
  return scheduleMap.has(dayIdx);
}

/**
 * Returns the exact Duo Gourmet hours string for a given weekday, if available.
 */
export function getDuoHoursForDay(place, dayValue = 'ALL') {
  if (!place || !place.duoGourmet) return '';
  if (dayValue === 'ALL') return place.duoGourmetSchedule || 'Disponível';
  const dayIdx = Number(dayValue);
  const scheduleMap = parseDuoScheduleByDay(place.duoGourmetSchedule);
  return scheduleMap.get(dayIdx) || place.duoGourmetSchedule || 'Disponível';
}

export function getWeekdayMeta(dayValue) {
  return WEEKDAYS.find((d) => d.value === String(dayValue)) || null;
}
