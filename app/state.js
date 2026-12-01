// Profile, progress and placeholder filling. Progress lives in localStorage on this device only.

const KEY = "dramaatje.v1";

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

// days / snipper: the reeks (see streak.js); days stays null until the first run fills it from `done`.
// reminder: the daily pop-up (see reminders.js). haptics: the tiny buzz on taps (see haptics.js).
// disclaimerSeen: the "it's all AI-generated" note on first launch has been acknowledged (see main.js).
// profile.pronoun: "hij" or "zij", picked as a male or female voice; it also decides how characters address you.
export const state = Object.assign({
  profile: null, done: {}, unlockAll: false, sound: true, haptics: true, disclaimerSeen: false,
  days: null, snipper: { bank: 0, used: [] },
  reminder: { on: false, time: "19:00" },
}, load());

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Private mode or storage blocked: progress just won't persist.
  }
}

export function resetProgress() {
  state.done = {};
  state.days = {};
  state.snipper = { bank: 0, used: [] };
  save();
}

export function markDone(id, mistakes) {
  const prev = state.done[id];
  state.done[id] = { mistakes: prev ? Math.min(prev.mistakes, mistakes) : mistakes, at: Date.now() };
  save();
}

export function fill(text) {
  const p = state.profile || {};
  return String(text ?? "")
    .replace(/\{naam\}/g, p.name || "jij")
    .replace(/\{land\}/g, p.land || "het buitenland")
    // {hij/zij}, {meneer/mevrouw}, {buurman/buurvrouw}…: first form for hij, second for zij
    .replace(/\{([^{}/]+)\/([^{}/]+)\}/g, (_, his, hers) => (p.pronoun === "zij" ? hers : his));
}

export let course = null;
const lessonCache = new Map();

export async function loadCourse() {
  if (!course) {
    const res = await fetch("../data/course.json");
    if (!res.ok) throw new Error(`course.json: ${res.status}`);
    course = await res.json();
  }
  return course;
}

export async function loadLesson(id) {
  if (!lessonCache.has(id)) {
    const res = await fetch(`../data/lessons/${id}.json`);
    if (!res.ok) throw new Error(`lesson ${id}: ${res.status}`);
    lessonCache.set(id, await res.json());
  }
  return lessonCache.get(id);
}

export function isUnlocked(entry) {
  if (state.unlockAll || entry.part === 0) return true;
  return entry.requires.every((id) => state.done[id]);
}

// The lesson you're on: the first one in Parts 1–3 that's open and not done yet (null once everything is done).
export function currentLesson() {
  return course?.lessons.find((l) => l.part > 0 && !state.done[l.id] && isUnlocked(l)) ?? null;
}

// Everyone you've met in the story: the cast of every finished lesson and of the one you're on, plus Emre, your
// work buddy, who sends the warm-up drills before your first day (even if you skipped them).
export function metCast() {
  const cur = currentLesson();
  const seen = new Set(["Emre"]);
  for (const l of course?.lessons || []) if (state.done[l.id] || l === cur) (l.cast || []).forEach((c) => seen.add(c));
  return seen;
}
