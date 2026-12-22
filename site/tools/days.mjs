/**
 * Draws the days of the home page's sample application.
 *
 *   node site/tools/days.mjs
 *
 * Writes public/days.css (where each day sits, and when the page changes while
 * you scroll) and public/img/days-*.svg (one line per day, as long as that
 * day's daylight in Toronto). Run it only after changing the dates below: the
 * site itself has no build step. The dates also appear in index.html and
 * fr/index.html, which are written by hand: change them there too.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '../public');

/** The sample application: an invented one. Order as in the app's timeline. */
const START = '2025-12-08';
const MILESTONES = [
  { date: '2025-12-08', color: '#a855f7' }, // submission
  { date: '2025-12-10', color: '#ef4444' }, // AOR
  { date: '2026-01-05', color: '#2dd4bf' }, // biometrics request
  { date: '2026-01-14', color: '#0d9488' }, // biometrics complete
  { date: '2026-02-03', color: '#3b82f6' }, // medicals complete
  { date: '2026-03-02', color: '#eab308' }, // background check
  { date: '2026-05-12', color: '#ca8a04' }, // background cleared
  { date: '2026-05-26', color: '#dc2626' }, // P1
  { date: '2026-06-02', color: '#b91c1c' }, // P2
  { date: '2026-06-23', color: '#22c55e' }, // eCOPR
  { date: '2026-07-27', color: '#f59e0b' }, // PR card
];
/** Days on which IRCC publishes new figures in the sample */
const RELEASES = [
  '2026-01-21',
  '2026-02-18',
  '2026-03-18',
  '2026-04-15',
  '2026-05-19',
  '2026-06-11',
];
/** Gaps drawn as large numbers: which one (1 is submission to AOR), and the day it sits on */
const GAPS = [
  [2, 14],
  [4, 50],
  [5, 65],
  [6, 111],
  [9, 191],
  [10, 213],
];
/** "Today" in the hero */
const TODAY = '2026-04-22';

/** Three other invented people. Each line ends on TODAY. */
const PEOPLE_FROM = '2025-07-14';
const PEOPLE = [
  [
    ['2025-09-09', '#a855f7'],
    ['2025-10-21', '#ef4444'],
    ['2025-12-02', '#2dd4bf'],
    ['2025-12-16', '#0d9488'],
    ['2026-02-10', '#3b82f6'],
  ],
  [
    ['2025-07-22', '#a855f7'],
    ['2025-09-03', '#ef4444'],
    ['2025-10-08', '#2dd4bf'],
    ['2025-10-29', '#0d9488'],
    ['2025-12-11', '#3b82f6'],
    ['2026-03-05', '#eab308'],
  ],
  [
    ['2025-09-29', '#a855f7'],
    ['2025-10-01', '#ef4444'],
    ['2025-10-27', '#2dd4bf'],
    ['2025-11-05', '#0d9488'],
    ['2025-11-28', '#3b82f6'],
    ['2025-12-29', '#eab308'],
    ['2026-02-17', '#ca8a04'],
    ['2026-03-03', '#dc2626'],
    ['2026-03-09', '#b91c1c'],
    ['2026-03-27', '#22c55e'],
  ],
];

const DAY = 86400000;
const at = (iso) => Date.parse(`${iso}T12:00:00Z`);
const dayOf = (iso, from = START) => Math.round((at(iso) - at(from)) / DAY);
const round = (n, d = 2) => String(+n.toFixed(d));

/** Hours between sunrise and sunset in Toronto (43.65° N) */
function daylight(ms) {
  const n = (ms - Date.UTC(new Date(ms).getUTCFullYear(), 0, 1)) / DAY;
  const g = (2 * Math.PI * (n - 0.5)) / 365;
  const tilt =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const lat = (43.65 * Math.PI) / 180;
  const zenith = (90.833 * Math.PI) / 180;
  const h = Math.acos(
    Math.cos(zenith) / (Math.cos(lat) * Math.cos(tilt)) - Math.tan(lat) * Math.tan(tilt)
  );
  return (h * 24) / Math.PI;
}
/** Line length, 0 to 1. The scale starts at 7 hours so the seasons show. */
const length = (iso, day) => (daylight(at(iso) + day * DAY) - 7) / 8.5;

const days = MILESTONES.map((m) => dayOf(m.date));
const last = days.at(-1);
const today = dayOf(TODAY);
/** Marks in the hero: other users' typical day for P2 (156 days after AOR) and IRCC's estimate of April 15 (3 months later) */
const MARKS = [days[1] + 156, dayOf('2026-07-15')];

/* ---------------------------------------------------------------- pictures */

const lines = (from, start, end, horizontal) => {
  let d = '';
  for (let i = start; i < end; i++) {
    const l = round(length(from, i) * 100, 1);
    d += horizontal ? `M${i + 0.5} 100v-${l}` : `M0 ${i + 0.5}h${l}`;
  }
  return d;
};
const path = (d, color, opacity) =>
  `<path d="${d}" stroke="${color}"${opacity ? ` stroke-opacity="${opacity}"` : ''}/>`;
const svg = (name, w, h, thickness, body) => {
  mkdirSync(join(PUBLIC, 'img'), { recursive: true });
  writeFileSync(
    join(PUBLIC, 'img', `${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" fill="none" stroke-width="${thickness}">${body}</svg>\n`
  );
};
const QUIET = '#94a3b8';

// The hero shows more days than the wait lasted: BEFORE days ahead of the first one
const BEFORE = 130;
const YEAR = 440;
const FIRST = new Date(at(START) - BEFORE * DAY).toISOString().slice(0, 10);
const shifted = (from, to) => lines(FIRST, from + BEFORE, to + BEFORE, true);
svg(
  'days-year',
  YEAR,
  100,
  0.5,
  MILESTONES.map((m, i) => path(shifted(days[i], days[i + 1] ?? last + 1), m.color)).join('')
);
svg('days-year-quiet', YEAR, 100, 0.5, path(shifted(-BEFORE, YEAR - BEFORE), QUIET, 0.38));
svg(
  'days-wait',
  100,
  last + 1,
  0.16,
  MILESTONES.map((m, i) => path(lines(START, days[i], days[i + 1] ?? last + 1), m.color)).join('')
);
svg('days-wait-quiet', 100, last + 1, 0.16, path(lines(START, 0, last + 1), QUIET, 0.45));

// The footer: the page's light ground comes down to the night in days, longest in June
svg(
  'days-night',
  YEAR,
  100,
  0.5,
  `<g transform="matrix(1 0 0 -1 0 100)">${path(shifted(-BEFORE, YEAR - BEFORE), '#64748b', 0.6)}</g>`
);

const span = dayOf(TODAY, PEOPLE_FROM) + 1;
PEOPLE.forEach((person, p) => {
  const starts = person.map(([date]) => dayOf(date, PEOPLE_FROM));
  svg(
    `days-person-${p + 1}`,
    span,
    100,
    0.5,
    path(lines(PEOPLE_FROM, 0, starts[0], true), QUIET, 0.28) +
      person
        .map(([, color], i) =>
          path(lines(PEOPLE_FROM, starts[i], starts[i + 1] ?? span, true), color)
        )
        .join('')
  );
});

/* -------------------------------------------------------------- stylesheet */

/** Scroll progress at which today's line reaches a day's line */
const pct = (day) => `${round(((day + 0.1) / (last + 1)) * 100, 3)}%`;
/** Keyframes that count up: value 0 before the first day, 1 from it, and so on */
const counting = (name, prop, list, position) =>
  `@keyframes ${name} {\n${[
    ...new Map([['0%', 0], ...list.map((day, i) => [position(day), i + 1]), ['100%', list.length]]),
  ]
    .map(([p, n]) => `  ${p} { ${prop}: ${n}; }\n`)
    .join('')}}\n`;

// The hero counts to "today" with this easing; milestones must land when the
// count passes them, so the easing is solved for each day.
const EASE = [0.3, 0.1, 0.25, 1];
const bezier = (a, b, u) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
const timeFor = (progress) => {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (bezier(EASE[1], EASE[3], mid) < progress) lo = mid;
    else hi = mid;
  }
  return bezier(EASE[0], EASE[2], lo);
};

const marked = [...new Set([...days, ...RELEASES.map((r) => dayOf(r)), today, ...MARKS])].sort(
  (a, b) => a - b
);
let css = `/* Written by tools/days.mjs. Do not edit: change the dates there and run it again. */

:root {
  --last: ${last};
  --today: ${today};
  --before: ${BEFORE}; /* days drawn ahead of the first one in days-year.svg */
  --year: ${YEAR}; /* days drawn in days-year.svg */
  --count-ease: cubic-bezier(${EASE.join(', ')});
}

/* --day: days since the application was sent. --len: that day's line, 0 to 1.
   --t: when the hero's count passes that day, 0 to 1. */
`;
for (const day of marked) {
  const t = day <= today ? ` --t: ${round(timeFor(day / today), 3)};` : '';
  css += `.d${day} { --day: ${day}; --len: ${round(length(START, day), 3)};${t} }\n`;
}
css += `\n/* First day of each month */\n`;
for (let i = 1; i <= last; i++) {
  const d = new Date(at(START) + i * DAY);
  if (d.getUTCDate() === 1) css += `.m${d.getUTCMonth() + 1} { --day: ${i}; }\n`;
}
css += `\n/* The longest gaps between milestones: the number is as large as the wait is long.
   Each sits on a day with nothing else beside it. */\n`;
for (const [i, day] of GAPS) {
  css += `.g${i} { --day: ${day}; --len: ${round(length(START, day), 3)}; --gap: ${days[i] - days[i - 1]}; }\n`;
}
css += `\n/* The steps of the playable timeline: the days each one fills in */\n`;
const CORE = [0, 1, 2, 3, 4, 6, 7, 8, 9, 10]; // the app counts ten steps; the start of the background check is not one
CORE.forEach((m, i) => {
  css += `.w${i + 1} { --a: ${days[m]}; --b: ${i + 1 < CORE.length ? days[CORE[i + 1]] : last + 1}; }\n`;
});
css += `\n/* Scrolling through the wait: --n is the day, --st is the last milestone reached (1 to ${days.length}),
   --es the last IRCC update */\n`;
css += `@keyframes n {\n  0%, ${pct(0)} { --n: 0; }\n  ${pct(last)}, 100% { --n: ${last}; }\n}\n`;
css += counting('st', '--st', days, pct);
css += counting('es', '--es', [...RELEASES.map((r) => dayOf(r)), days[9]], pct);
css += `\n/* The tip of today's line */\n@keyframes tip {\n`;
for (let day = 0; day <= last; day += 11)
  css += `  ${pct(day)} { --tip: ${round(length(START, day), 3)}; }\n`;
css += `}\n`;
css += `\n/* The same for the hero, by time */\n`;
css += counting(
  'st-hero',
  '--st',
  days.filter((d) => d <= today),
  (d) => `${round(timeFor(d / today) * 100, 2)}%`
);

writeFileSync(join(PUBLIC, 'days.css'), css);
console.log(
  `${last} days, today is day ${today}. Milestones: ${days.join(', ')}. Updates: ${RELEASES.map((r) => dayOf(r)).join(', ')}.`
);
