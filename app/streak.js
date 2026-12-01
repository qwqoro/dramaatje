// The reeks (streak): days in a row with at least one finished lesson. Replays and Unit 0 drills count too.
// - The day ends at 04:00, not midnight, so a lesson in bed at half past twelve still counts for the evening before.
// - Every 7 days in a row earns a snipperdag (a day off), up to 2. A missed day uses one up automatically: it keeps
//   the reeks alive but doesn't add to it. A gap bigger than the saved snipperdagen ends the reeks; the snipperdagen
//   stay for the next one.
// - The reeks is never stored as a number. It's counted from the day log every time, so a clock change or a bug
//   can't leave a wrong counter behind.
//
// state.days    { "2026-11-26": 2 }               lessons finished per day
// state.snipper { bank: 1, used: ["2026-11-20"] }  saved snipperdagen, and the days they covered

import { state, save } from "./state.js";

const DAY_ENDS_AT = 4; // o'clock
export const SNIPPER_EVERY = 7;
export const SNIPPER_MAX = 2;

const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// The day a moment belongs to, as "YYYY-MM-DD" in local time. (Not toISOString(): that's the UTC date, which would
// put an evening lesson in Amsterdam on the wrong day.)
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  d.setHours(d.getHours() - DAY_ENDS_AT);
  return keyOf(d);
}

export function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  return keyOf(new Date(y, m - 1, d + n, 12));
}

// First run with the reeks: fill the day log from the lessons already finished on this device. That's only the
// last time each lesson was played, but it's what there is.
export function initStreak() {
  state.snipper ||= { bank: 0, used: [] };
  if (state.days) return;
  state.days = {};
  for (const d of Object.values(state.done)) if (d?.at) bump(dayKey(d.at));
  save();
}

function bump(key) {
  state.days[key] = (state.days[key] || 0) + 1;
}

const covers = (key, used) => !!state.days[key] || used.has(key);

// Spend snipperdagen on the days missed since the last day that counts, if there are enough of them. Runs before
// every look at the reeks, so a phone left open overnight catches up too. Returns how many it used.
function bridgeGap(today) {
  const used = new Set(state.snipper.used);
  if (covers(addDays(today, -1), used)) return 0;
  const last = [...Object.keys(state.days), ...used].filter((k) => k < today).sort().at(-1);
  if (!last) return 0;
  const missed = [];
  for (let k = addDays(last, 1); k < today; k = addDays(k, 1)) missed.push(k);
  if (!missed.length || missed.length > state.snipper.bank) return 0;
  state.snipper.bank -= missed.length;
  state.snipper.used.push(...missed);
  save();
  return missed.length;
}

// { days, doneToday, bank, spent }: days = the reeks, counting today once a lesson is done; spent = snipperdagen
// used up by this very call (so the caller can say so, once).
export function streak() {
  const today = dayKey();
  const spent = bridgeGap(today);
  const used = new Set(state.snipper.used);
  const doneToday = !!state.days[today];
  let days = doneToday ? 1 : 0;
  for (let k = addDays(today, -1); covers(k, used); k = addDays(k, -1)) if (state.days[k]) days++;
  return { days, doneToday, bank: state.snipper.bank, spent };
}

// The last 7 days, oldest first: "done", "snipper", "missed", or "open" (today, no lesson yet).
export function lastWeek() {
  const today = dayKey();
  const used = new Set(state.snipper.used);
  return Array.from({ length: 7 }, (_, i) => {
    const key = addDays(today, i - 6);
    const status = state.days[key] ? "done" : used.has(key) ? "snipper" : key === today ? "open" : "missed";
    return { key, status, today: key === today };
  });
}

// Call when a lesson is finished. The first lesson of the day may earn a snipperdag.
export function recordDay() {
  const today = dayKey();
  bridgeGap(today);
  const first = !state.days[today];
  bump(today);
  if (first && streak().days % SNIPPER_EVERY === 0 && state.snipper.bank < SNIPPER_MAX) state.snipper.bank++;
  save();
}
