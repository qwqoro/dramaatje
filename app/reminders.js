// The daily reminder (herinnering): a pop-up notification on Android, written as a chat message from someone in the
// story. It's scheduled on the phone itself through the Capacitor Local Notifications plugin, so it shows at the set
// time even when the app is closed and the phone is offline. In a browser there's no plugin: reminders are planned
// but never shown, and Instellingen shows the next one so the text can still be checked.
//
// Whenever the app opens or comes back to the front, a lesson is finished or the setting changes, every pending
// reminder is cancelled and the plan is made again:
// - today at the set time, unless a lesson is already done today (or the time has passed);
// - the same time on each of the next 3 days;
// - one last "we missen je" a week from now.
// Nothing after that, so someone who stops opening the app gets at most 5 reminders and then silence.
//
// Android details: the reminders use their own channel with high importance, which is what makes them pop up on
// screen (heads-up) instead of only showing an icon in the status bar. They're exact alarms that also wake an idle
// phone, thanks to USE_EXACT_ALARM in the app's manifest (granted at install). Without it (Android 12, or a build
// with that permission removed for the Play Store) they fall back to inexact alarms, which Android may deliver up
// to an hour late. They're never asked for as exact when that isn't allowed, because the plugin would then open the
// "Alarms & reminders" settings screen on every schedule call.

import { state, save, course, currentLesson, metCast, fill } from "./state.js";
import { streak, dayKey } from "./streak.js";
import { avatarSlug } from "./people.js";

const cap = window.Capacitor;
export const native = cap?.isNativePlatform?.() === true;
// The app has no bundler, so it talks to the plugin through Capacitor's bridge directly instead of importing
// @capacitor/local-notifications.
const LN = (method, options = {}) => cap.nativePromise("LocalNotifications", method, options);

const CHANNEL = "herinneringen";
const FIRST_ID = 1001;
const DAILY = 4; // today + the next 3 days
const LAST_CALL = 7; // days from now

// Lines per character, only from people you've already met in the story. {n} = days in a row, {tijd} = the
// reminder time, {groet} = goedemorgen / goedemiddag / goedenavond. Simple Dutch: Part 1 learners get these too.
const LINES = {
  Sanne: [
    "Joh, waar blijf je? Ik heb nieuws! 👀",
    "Ik heb even pauze op mijn nachtdienst. Oefen je mee? ☕",
    "Nou… je raadt nooit wat er gebeurd is. Kom even kijken!",
  ],
  Joost: [
    "Ik heb een plan. Een goed plan! Echt! 😅",
    "Heb jij nog kaas? Vraag voor een vriend. 🧀",
    "Even een vraagje… Ben je thuis? Ik heb geen sleutel. 🔑",
  ],
  "Mevrouw Bakker": [
    "{groet}. Heeft u vandaag al geoefend? Gr. R. Bakker",
    "Ik hoor niets van boven. Alles goed? Gr. R. Bakker",
  ],
  Emre: [
    "Tien minuutjes Nederlands? Kom op, dat kun je! 💪",
    "Zeg maar na: „Ik ga nu even oefenen.” 😄",
  ],
  Priya: [
    "Zullen we even samen oefenen? 📚",
    "Het examen komt eraan… Nog één lesje?",
  ],
  Ingrid: ["{tijd} Nederlands oefenen. Staat in je agenda. 📅"],
  Wim: ["Elke dag een beetje, dan komt het goed. Groet, Wim"],
  Femke: ["📣 Kom op! Nederlands oefenen! NU!"],
  Lotte: ["Ik heb vandaag al twee lessen gedaan. En jij? 😏"],
};
const STREAK_LINES = [
  "🔥 {n} dagen op rij! Vandaag nog niet geoefend… Even tien minuutjes?",
  "Je reeks staat op {n} dagen 🔥 Niet nu stoppen, hoor!",
];
const STREAK_FROM = ["Sanne", "Emre", "Priya", "Joost"]; // they say je; Mevrouw Bakker would never
// About the lesson you're on, from someone in it. Mevrouw Bakker says u, everyone else je.
const TEASER = "Kom je? Er is nieuws: „{les}” 👀";
const TEASER_U = "{groet}. Er is iets gebeurd: „{les}”. Gr. R. Bakker";
const MISS_YOU = { Sanne: "Waar was je?! Je hebt zóveel gemist. 😱", Emre: "Hé, alles goed? We missen je! 👋" };

// The characters with lines whom you've already met.
function met() {
  const seen = metCast();
  return Object.keys(LINES).filter((c) => seen.has(c));
}

function hash(s) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
const pick = (list, seed) => list[hash(seed) % list.length];
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const greeting = (d) => (d.getHours() < 12 ? "Goedemorgen" : d.getHours() < 18 ? "Goedemiddag" : "Goedenavond");
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// used: who already wrote in this plan, and whether the teaser about the current lesson was used, so the days
// in one plan don't repeat each other.
function message(at, s, now, lastCall, used) {
  const key = dayKey(at);
  const people = met();
  const cur = currentLesson();
  const fresh = (list) => (list.some((p) => !used.people.has(p)) ? list.filter((p) => !used.people.has(p)) : list);
  const vars = { tijd: hhmm(at), groet: greeting(at), n: s.days, les: (cur?.title ?? "").replace(/\*/g, "") };
  let title, body;
  // If this one fires, no lesson was done between now and then. The reeks is still alive if the days missed
  // until then fit in the saved snipperdagen.
  const missed = daysBetween(dayKey(now), key) - (s.doneToday ? 1 : 0);
  if (lastCall) {
    title = people.includes("Sanne") ? "Sanne" : "Emre";
    body = MISS_YOU[title];
  } else if (s.days >= 2 && missed <= s.bank) {
    const from = STREAK_FROM.filter((p) => people.includes(p));
    title = pick(fresh(from.length ? from : ["Emre"]), key);
    body = pick(STREAK_LINES, key + "reeks");
  } else if (cur && !used.teased && hash(key) % 2 === 0) {
    const cast = (cur.cast || []).filter((c) => people.includes(c));
    title = pick(fresh(cast.length ? cast : people), key);
    body = title === "Mevrouw Bakker" ? TEASER_U : TEASER;
    used.teased = true;
  } else {
    title = pick(fresh(people), key);
    body = pick(LINES[title], key + title);
  }
  used.people.add(title);
  body = fill(body.replace(/\{(tijd|groet|n|les)\}/g, (_, k) => vars[k]));
  return { at, title, body };
}

// The reminders that would be scheduled right now (empty when they're off).
export function plan(now = new Date()) {
  if (!state.reminder?.on || !course) return [];
  const [hh, mm] = (state.reminder.time || "19:00").split(":").map(Number);
  const at = (i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hh, mm);
  const s = streak();
  const used = { people: new Set(), teased: false };
  const out = [];
  for (let i = 0; i < DAILY; i++) {
    const t = at(i);
    if (t > now && !state.days[dayKey(t)]) out.push(message(t, s, now, false, used));
  }
  out.push(message(at(LAST_CALL), s, now, true, used));
  return out;
}

let channelReady = false;
async function apply() {
  const list = plan();
  if (!native) return list;
  try {
    await LN("cancelAll");
    await LN("removeAllDeliveredNotifications"); // you've opened the app: yesterday's pop-up has done its job
    if (!list.length) return list;
    if (!channelReady) {
      await LN("createChannel", {
        id: CHANNEL, name: "Dagelijkse herinnering", description: "Een berichtje als je vandaag nog niet hebt geoefend",
        importance: 4, visibility: 1, vibration: true,
      });
      channelReady = true;
    }
    const exact = (await LN("checkExactNotificationSetting")).exact_alarm === "granted";
    await LN("schedule", {
      notifications: list.map((r, i) => ({
        id: FIRST_ID + i, title: r.title, body: r.body, largeBody: r.body, channelId: CHANNEL, autoCancel: true,
        // the sender's round picture, an Android drawable in android/app/src/main/res/drawable-nodpi/
        largeIcon: `avatar_${avatarSlug(r.title).replace(/-/g, "_")}`,
        schedule: { at: r.at, allowWhileIdle: true }, isExactNotification: exact,
      })),
    });
  } catch (err) {
    console.warn("Herinneringen:", err?.message || err);
  }
  return list;
}

// One at a time: the app coming to the front and a lesson finishing can ask at the same moment.
let queue = Promise.resolve();
export function reschedule() {
  queue = queue.then(apply, apply);
  return queue;
}

// "granted", "denied", "prompt" (not asked yet), or "web" (a browser: nothing to ask).
export async function permission() {
  if (!native) return "web";
  try {
    return (await LN("checkPermissions")).display;
  } catch {
    return "denied";
  }
}

// Asks Android for permission if needed (the system dialog only shows the first time or two), then turns the
// reminders on. Returns false if notifications aren't allowed.
export async function turnOn() {
  let p = await permission();
  if (p !== "granted" && p !== "web") {
    try {
      p = (await LN("requestPermissions")).display;
    } catch {
      p = "denied";
    }
  }
  if (p !== "granted" && p !== "web") return false;
  state.reminder.on = true;
  save();
  await reschedule();
  return true;
}

export async function turnOff() {
  state.reminder.on = false;
  save();
  await reschedule();
}

export async function setTime(value) {
  state.reminder.time = /^\d\d:\d\d$/.test(value) ? value : "19:00";
  save();
  await reschedule();
}

export function initReminders() {
  reschedule();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reschedule();
  });
}
