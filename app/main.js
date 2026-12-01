import { state, save, resetProgress, loadCourse, isUnlocked, course, currentLesson } from "./state.js";
import { initStreak, streak, lastWeek, SNIPPER_EVERY, SNIPPER_MAX } from "./streak.js";
import * as reminders from "./reminders.js";
import { esc, inline } from "./md.js";
import { playLesson } from "./lesson.js";
import * as sfx from "./sounds.js";
import { icon } from "./icons.js";
import { DECOS, FINALE, decoHtml, RATIO } from "./decos.js";
import "./emoji.js";
import { buzz } from "./haptics.js";
import { openSheet, closeSheet } from "./sheet.js";
import { hideSplash, splashGone } from "./splash.js";

const app = document.getElementById("app");

// Dutch names, with the article where Dutch uses one ("Ik kom uit de Verenigde Staten"). Shown in A–Z order of the
// name itself, so "de Verenigde Staten" sits under V.
const bareName = (c) => c.replace(/^(de|het) /, "");
const COUNTRIES = [
  "Afghanistan", "Albanië", "Algerije", "Angola", "Argentinië", "Armenië", "Aruba", "Australië", "Azerbeidzjan",
  "Bangladesh", "Belarus", "België", "Benin", "Bolivia", "Bosnië en Herzegovina", "Brazilië", "Bulgarije", "Burundi",
  "Cambodja", "Canada", "Chili", "China", "Colombia", "Costa Rica", "Cuba", "Curaçao", "Cyprus",
  "de Democratische Republiek Congo", "Denemarken", "de Dominicaanse Republiek", "Duitsland",
  "Ecuador", "Egypte", "El Salvador", "Eritrea", "Estland", "Ethiopië",
  "de Filipijnen", "Finland", "Frankrijk", "Gambia", "Georgië", "Ghana", "Griekenland", "Guatemala", "Guinee",
  "Haïti", "Honduras", "Hongarije", "Hongkong", "Ierland", "IJsland", "India", "Indonesië", "Irak", "Iran", "Israël", "Italië", "Ivoorkust",
  "Jamaica", "Japan", "Jemen", "Jordanië", "Kaapverdië", "Kameroen", "Kazachstan", "Kenia", "Kirgizië", "Koeweit",
  "Kosovo", "Kroatië", "Letland", "Libanon", "Liberia", "Libië", "Litouwen", "Luxemburg",
  "Madagaskar", "Maleisië", "Mali", "Malta", "Marokko", "Mauritius", "Mexico", "Moldavië", "Mongolië", "Montenegro",
  "Mozambique", "Myanmar", "Namibië", "Nepal", "Nicaragua", "Nieuw-Zeeland", "Nigeria", "Noord-Macedonië", "Noorwegen",
  "Oeganda", "Oekraïne", "Oezbekistan", "Oostenrijk", "Pakistan", "Palestina", "Panama", "Paraguay", "Peru", "Polen",
  "Portugal", "Qatar", "Roemenië", "Rusland", "Rwanda", "Saoedi-Arabië", "Senegal", "Servië", "Sierra Leone",
  "Singapore", "Slovenië", "Slowakije", "Soedan", "Somalië", "Spanje", "Sri Lanka", "Suriname", "Syrië",
  "Tadzjikistan", "Taiwan", "Tanzania", "Thailand", "Togo", "Tsjechië", "Tunesië", "Turkije", "Turkmenistan",
  "Uruguay", "Venezuela", "de Verenigde Arabische Emiraten", "het Verenigd Koninkrijk", "de Verenigde Staten", "Vietnam",
  "Zambia", "Zimbabwe", "Zuid-Afrika", "Zuid-Korea", "Zweden", "Zwitserland",
].sort((a, b) => bareName(a).localeCompare(bareName(b), "nl"));

const KIND_ICON = { ontknoping: "starFill", exam: "cap" };
const logo = (cls = "") => `<span class="logo ${cls}">${icon("chat")}</span>`;

let opening = true; // the first screen after the app opens (it builds itself up under the splash)

function route() {
  const first = opening;
  opening = false;
  closeSheet();
  app.classList.remove("lesson-mode");
  if (!state.disclaimerSeen) return renderDisclaimer();
  if (!state.profile) return renderOnboarding();
  const [, page, arg] = location.hash.split("/");
  if (page === "lesson" && arg) return startLesson(arg);
  if (page === "settings") return renderSettings();
  return renderPath(first);
}

window.addEventListener("hashchange", route);

// ---------- disclaimer, onboarding & settings ----------

// Shown once, the very first time the app opens: it's there as the splash fades, before the profile questions.
function renderDisclaimer() {
  app.innerHTML = `
    <main class="screen onboarding">
      <div class="hero">${logo("big")}<h1>Even serieus</h1><p>Just for a moment, promise</p></div>
      <div class="card notice">
        <p><strong>Dramaatje is fully AI-generated:</strong> the stories, the characters, the photos and the voices.</p>
        <p>So take everything in it with a grain of salt. The Dutch, the facts and the tips can be off, and you may
          run into some stereotypes or pretty weird scenarios along the way.</p>
        <p>Overall, it's meant to be a funny app full of jokes and drama. Please don't take it too seriously!</p>
        <button class="btn primary" id="ok">Begrepen!</button>
      </div>
    </main>`;
  app.querySelector("#ok").addEventListener("click", () => {
    state.disclaimerSeen = true;
    save();
    route();
  });
}

function profileForm(p = {}) {
  const opts = COUNTRIES.map((c) => `<option ${p.land === c ? "selected" : ""}>${esc(c)}</option>`).join("");
  return `
    <label class="field"><span>Hoe heet je? <small>Your name</small></span>
      <input name="name" required maxlength="30" autocomplete="given-name" value="${esc(p.name || "")}"></label>
    <fieldset class="field"><legend>Welke stem kies je? <small>Male or female voice</small></legend>
      <label class="choice"><input type="radio" name="pronoun" value="hij" ${p.pronoun === "hij" ? "checked" : ""} required> Mannenstem</label>
      <label class="choice"><input type="radio" name="pronoun" value="zij" ${p.pronoun === "zij" ? "checked" : ""}> Vrouwenstem</label>
    </fieldset>
    <label class="field"><span>Waar kom je vandaan? <small>Optional — used in lesson 1.1</small></span>
      <select name="land"><option value="">— overslaan —</option>${opts}</select></label>`;
}

function readProfile(form) {
  const d = new FormData(form);
  return { name: d.get("name").trim(), pronoun: d.get("pronoun"), land: d.get("land") || "" };
}

function renderOnboarding() {
  app.innerHTML = `
    <main class="screen onboarding">
      <div class="hero">${logo("big")}<h1>Dramaatje</h1>
        <p>Learn Dutch through group chats full of drama, set in Amstelveen.</p></div>
      <form class="card form">${profileForm()}<button class="btn primary" type="submit">Beginnen</button></form>
    </main>`;
  app.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.profile = readProfile(e.target);
    save();
    location.hash = "#/path";
    route();
  });
}

function renderSettings() {
  app.innerHTML = `
    <header class="topbar"><a class="icon-btn" href="#/path" aria-label="Back">${icon("arrowLeft")}</a><h2>Instellingen</h2><span></span></header>
    <main class="screen">
      <form class="card form">${profileForm(state.profile)}<button class="btn primary" type="submit">Opslaan</button></form>
      <div class="card">
        <label class="toggle"><input type="checkbox" id="sound" ${state.sound !== false ? "checked" : ""}>
          <span>Geluidseffecten <small>Sounds for new messages and for your answers</small></span></label>
        <label class="toggle"><input type="checkbox" id="haptics" ${state.haptics !== false ? "checked" : ""}>
          <span>Trillen <small>A tiny buzz when you tap a button</small></span></label>
        <div class="remind">
          <div class="toggle-row">
            <label class="toggle"><input type="checkbox" id="remind" ${state.reminder.on ? "checked" : ""}>
              <span>Dagelijkse herinnering <small>A pop-up from someone in the story, only on days you haven't done a lesson yet</small></span></label>
            <input type="time" id="remind-time" aria-label="Hoe laat?" value="${esc(state.reminder.time)}" ${state.reminder.on ? "" : "disabled"}>
          </div>
          <p class="muted small remind-note" id="remind-note" hidden></p>
        </div>
        <label class="toggle"><input type="checkbox" id="unlock" ${state.unlockAll ? "checked" : ""}>
          <span>Unlock every lesson <small>Jump to any lesson without finishing the ones before it</small></span></label>
        <button class="btn danger" id="reset">Reset progress</button>
      </div>
    </main>`;
  app.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.profile = readProfile(e.target);
    save();
    toast("Opgeslagen");
  });
  app.querySelector("#sound").addEventListener("change", (e) => {
    state.sound = e.target.checked;
    save();
    if (state.sound) sfx.received();
  });
  app.querySelector("#haptics").addEventListener("change", (e) => {
    state.haptics = e.target.checked;
    save();
    buzz(); // a sample, so you feel what you just switched on (nothing when it's off)
  });
  wireReminderSetting();
  app.querySelector("#unlock").addEventListener("change", (e) => { state.unlockAll = e.target.checked; save(); reminders.reschedule(); });
  app.querySelector("#reset").addEventListener("click", () => {
    if (confirm("Reset all lesson progress and your reeks on this device?")) {
      resetProgress();
      reminders.reschedule();
      toast("Progress reset");
    }
  });
}

const NOT_ALLOWED = `Dramaatje mag geen meldingen sturen. <small>Turn notifications on in Android's settings
  (Apps › Dramaatje › Notifications), then switch this on again.</small>`;

function wireReminderSetting() {
  const toggle = app.querySelector("#remind");
  const time = app.querySelector("#remind-time");
  const note = app.querySelector("#remind-note");
  const show = (html) => { note.innerHTML = html; note.hidden = !html; };
  // Under the switch, only when it can't work: Android has notifications for Dramaatje turned off.
  async function update() {
    time.disabled = !state.reminder.on;
    const p = state.reminder.on ? await reminders.permission() : "granted";
    show(p === "granted" || p === "web" ? "" : NOT_ALLOWED);
  }
  toggle.addEventListener("change", async () => {
    toggle.disabled = true;
    if (!toggle.checked) await reminders.turnOff();
    else if (!(await reminders.turnOn())) {
      toggle.checked = false;
      toggle.disabled = false;
      return show(NOT_ALLOWED);
    }
    toggle.disabled = false;
    update();
  });
  time.addEventListener("change", async () => {
    await reminders.setTime(time.value);
    time.value = state.reminder.time; // a cleared field goes back to the time actually used
    update();
  });
  update();
}

// ---------- path ----------

// One stop on the road: a ringed circle on alternating sides (left, right, left…) with the lesson's number and
// title underneath.
function node(l, cur, idx) {
  const done = !!state.done[l.id];
  const open = isUnlocked(l);
  const cls = ["step", idx % 2 ? "right" : "left", done ? "done" : "", l.id === cur?.id ? "current" : "", open ? "" : "locked", l.kind].join(" ");
  const face = done ? icon("check") : !open ? icon("lock") : KIND_ICON[l.kind] ? icon(KIND_ICON[l.kind]) : l.id.split(".")[1];
  const tag = { ontknoping: " · Ontknoping", exam: " · Examen", warmup: "" }[l.kind] ?? "";
  return `<div class="${cls}" data-id="${l.id}">
      <button class="node" aria-label="Lesson ${l.id}: ${esc(l.title)}"><span class="node-face">${face}</span></button>
      <div class="step-label" aria-hidden="true"><small>${l.id}${tag}</small><span>${esc(l.title)}</span></div>
    </div>`;
}

function renderPath(intro = false) {
  const cur = currentLesson();
  const byId = Object.fromEntries(course.lessons.map((l) => [l.id, l]));
  const doneCount = Object.keys(state.done).filter((id) => !id.startsWith("0.")).length;
  const main = course.lessons.filter((l) => l.part > 0).length;
  const lastUnit = course.parts.at(-1).units.at(-1);
  const s = streak();
  let gap = 0;
  let html = `
    <header class="topbar"><span class="brand">${logo()} Dramaatje</span>
      ${streakPill(s)}
      <span class="pill">${doneCount}/${main}</span>
      <a class="icon-btn" href="#/settings" aria-label="Settings">${icon("settings")}</a></header>
    <main class="screen path">`;
  for (const part of course.parts) {
    if (part.part === 0) {
      const u = part.units[0];
      html += `<details class="warmup card"><summary><strong>Unit 0 · ${esc(u.name)}</strong>
          <span class="muted small">Optional warm-up: sounds, spelling, numbers</span></summary>
          <div class="nodes">${u.lessons.map((id, i) => node(byId[id], null, i)).join("")}</div></details>`;
      continue;
    }
    const first = byId[part.units[0].lessons[0]];
    html += `<section class="part"><div class="part-banner"><small>Deel ${part.part} · ${esc(first.level)}</small>
      <h2>${esc(part.name)}</h2></div>`;
    for (const u of part.units) {
      const n = u.lessons.filter((id) => state.done[id]).length;
      // the scene in the pocket after this unit; after the very last one, the finale beside 3.51
      const deco = u === lastUnit ? FINALE : DECOS[gap++];
      html += `<div class="unit-head"><span>Unit ${u.unit}</span><strong>${esc(u.name)}</strong>
        <span class="muted small">${n}/${u.lessons.length}</span></div>
        <div class="nodes${deco ? " has-deco" : ""}">${deco ? decoHtml(deco) : ""}${u.lessons.map((id, i) => node(byId[id], cur, i)).join("")}</div>`;
    }
    html += `</section>`;
  }
  app.innerHTML = html + `</main>`;
  app.querySelector("#streak").addEventListener("click", openStreakSheet);
  if (s.spent) toast(s.spent > 1 ? `${s.spent} snipperdagen gebruikt: je reeks blijft staan` : "Snipperdag gebruikt: je reeks blijft staan");
  app.querySelectorAll(".step").forEach((s) => s.addEventListener("click", () => openLessonSheet(byId[s.dataset.id])));
  trailObserver.disconnect();
  app.querySelector(".step.current")?.scrollIntoView({ block: "center" });
  if (intro) introPath();
  app.querySelectorAll(".nodes").forEach((box) => { drawTrail(box); trailObserver.observe(box); });
}

// When the app opens, the road builds itself up from the top of the screen down: each stop (and each unit heading
// on the way) pops in as the road reaches it, and the road draws itself from stop to stop (drawTrail adds that part).
// Only what's on screen takes part; the rest is out of sight anyway. Held hidden under the splash, played as it fades.
let intro = null; // { gap, start } while it plays

function introPath() {
  const screen = app.querySelector(".path");
  const items = [...screen.querySelectorAll(".warmup, .part-banner, .unit-head, .step")].filter((el) => {
    if (el.parentElement.closest("details:not([open])")) return false; // the folded-away warm-up lessons
    const r = el.getBoundingClientRect();
    return r.height && r.bottom > 0 && r.top < innerHeight;
  });
  if (!items.length) return;
  const gap = Math.min(55, 700 / items.length); // ms between one stop and the next; the whole thing stays under a second
  items.forEach((el, i) => { el.style.setProperty("--d", `${Math.round(i * gap)}ms`); el.dataset.intro = ""; });
  // a unit's scene comes in just after the last stop beside it
  screen.querySelectorAll(".nodes > .deco").forEach((deco) => {
    const last = [...deco.parentElement.querySelectorAll(".step")].at(-1);
    if (last?.dataset.intro !== undefined) {
      deco.style.setProperty("--d", `${parseFloat(last.style.getPropertyValue("--d")) + 120}ms`);
      deco.dataset.intro = "";
    }
  });
  intro = { gap, start: 0 };
  screen.classList.add("intro-pending");
  splashGone.then(() => {
    intro.start = performance.now();
    screen.classList.replace("intro-pending", "intro-run");
    setTimeout(() => {
      screen.classList.remove("intro-run");
      screen.querySelectorAll("[data-intro]").forEach((el) => { delete el.dataset.intro; el.style.removeProperty("--d"); });
      intro = null;
    }, items.length * gap + 900);
  });
}

// The road's share of the opening: each stretch draws itself between the moment its first stop pops in and the moment
// the next one does. If the road is redrawn halfway (a resize), the stretches pick up where they were.
function introTrail(box) {
  if (!intro || !box.closest(".intro-pending, .intro-run")) return;
  const steps = [...box.querySelectorAll(".step")];
  const since = intro.start ? performance.now() - intro.start : 0;
  const delay = (el) => (el?.dataset.intro !== undefined ? parseFloat(el.style.getPropertyValue("--d")) : null);
  box.querySelectorAll(".trail path").forEach((path) => {
    const i = +path.dataset.i;
    const end = delay(steps[i]);
    if (end === null) return;
    const start = delay(steps[i - 1]) ?? end - intro.gap;
    path.classList.add("intro-seg");
    path.style.cssText = `--len:${path.getTotalLength().toFixed(1)};--d:${Math.round(start - since)}ms;--t:${Math.max(40, Math.round(end - start))}ms`;
  });
}

// The road: a thick track behind the circles that snakes down the screen. From each circle it runs sideways
// towards the edge, swings round in a wide U-turn and comes back into the next circle on the row below. Green
// where you've already walked it, accent colour for the stretch you're on now. It's measured from the circles after layout, so it fits any screen
// width, and redrawn whenever a block changes size (opening Unit 0, turning the phone).
const trailObserver = new ResizeObserver((entries) => entries.forEach((e) => drawTrail(e.target)));

function drawTrail(box) {
  box.querySelector(".trail")?.remove();
  const nodes = [...box.querySelectorAll(".node")];
  const b = box.getBoundingClientRect();
  if (nodes.length < 2 || !b.width) return;
  const css = getComputedStyle(box);
  const track = parseFloat(css.getPropertyValue("--track")) || 16;
  const edge = parseFloat(css.getPropertyValue("--edge")) || 6;
  const pts = nodes.map((n) => {
    const r = n.getBoundingClientRect(), step = n.closest(".step"), s = step.classList;
    const lab = step.querySelector(".step-label").getBoundingClientRect();
    return {
      x: r.left + r.width / 2 - b.left, y: r.top + r.height / 2 - b.top, rad: r.width / 2,
      labL: lab.left - b.left, labR: lab.right - b.left, labB: lab.bottom - b.top,
      done: s.contains("done"), open: !s.contains("locked"),
    };
  });
  const f = (n) => n.toFixed(1);
  let paths = "";
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i];
    const sx = Math.sign(c.x - a.x); // +1: the road heads right and turns on the right edge; -1: on the left edge
    const xt = sx > 0 ? b.width - edge - track / 2 : edge + track / 2; // where the outer side of the U-turn runs
    // a half circle when there's room; on narrow screens two tighter corners with a short straight bit between
    const r = Math.max(0, Math.min((c.y - a.y) / 2, Math.abs(xt - a.x), Math.abs(xt - c.x)));
    const sweep = sx > 0 ? 1 : 0;
    let d = `M${f(a.x)} ${f(a.y)}`;
    if (!sx || !r) d += ` L${f(c.x)} ${f(c.y)}`;
    else d += ` H${f(xt - sx * r)} A${f(r)} ${f(r)} 0 0 ${sweep} ${f(xt)} ${f(a.y + r)} V${f(c.y - r)}`
      + ` A${f(r)} ${f(r)} 0 0 ${sweep} ${f(xt - sx * r)} ${f(c.y)} H${f(c.x)}`;
    const cls = a.done && c.done ? "walked" : a.done && c.open ? "next" : "";
    paths += `<path d="${d}" data-i="${i}"${cls ? ` class="${cls}"` : ""}/>`;
  }
  box.insertAdjacentHTML("afterbegin",
    `<svg class="trail" width="${b.width}" height="${b.height}" viewBox="0 0 ${b.width} ${b.height}" aria-hidden="true">${paths}</svg>`);
  introTrail(box);

  // The unit's scene sits in the pocket at the end of its road: beside the last stop, on the far side from it,
  // below the title of the stop before, standing on the bottom of the block (just above the next unit's heading).
  // As big as the pocket allows, up to a cap; hidden if the screen is too narrow for it to read.
  const deco = box.querySelector(":scope > .deco");
  if (deco) {
    const last = pts.at(-1), prev = pts.at(-2);
    const right = last.x < b.width / 2;
    const x0 = right ? Math.max(last.x + last.rad, last.labR) + 12 : edge;
    const x1 = right ? b.width - edge : Math.min(last.x - last.rad, last.labL) - 12;
    const y0 = prev.labB + 12, y1 = b.height - 6;
    const w = Math.min(x1 - x0, (y1 - y0) * RATIO, 200), h = w / RATIO;
    Object.assign(deco.style, { left: `${(x0 + x1) / 2 - w / 2}px`, top: `${y1 - h}px`, width: `${w}px`, height: `${h}px` });
    deco.classList.toggle("placed", w >= 96);
  }
}

// ---------- reeks (streak) ----------

const dagen = (n) => `${n} ${n === 1 ? "dag" : "dagen"}`;

// Grey until today's lesson is done, then lit.
function streakPill(s) {
  return `<button class="pill streak${s.doneToday ? " lit" : ""}" id="streak"
    aria-label="Reeks: ${dagen(s.days)} op rij${s.doneToday ? ", vandaag gedaan" : ""}">${icon("flame")}${s.days}</button>`;
}

// The app can sit open in the background past 04:00: bring the pill up to date when it comes back.
function refreshStreakPill() {
  const pill = app.querySelector("#streak");
  if (!pill) return;
  pill.outerHTML = streakPill(streak());
  app.querySelector("#streak").addEventListener("click", openStreakSheet);
}

const WEEKDAY = ["zo", "ma", "di", "wo", "do", "vr", "za"];

function openStreakSheet() {
  const s = streak();
  const status = s.doneToday ? "Vandaag al geoefend. Tot morgen! 👋"
    : s.days ? `Nog geen les vandaag. Doe er één, dan wordt het ${s.days + 1}!`
    : "Doe vandaag een les om een nieuwe reeks te beginnen.";
  const week = lastWeek().map((d) => {
    const face = d.status === "done" ? icon("check") : d.status === "snipper" ? icon("coffee") : "";
    const label = { done: "les gedaan", snipper: "snipperdag", missed: "geen les", open: "nog geen les" }[d.status];
    const wd = WEEKDAY[new Date(`${d.key}T12:00`).getDay()];
    return `<li class="${d.status}${d.today ? " today" : ""}" aria-label="${d.today ? "vandaag" : wd}: ${label}">
      <span class="dot">${face}</span><small>${wd}</small></li>`;
  }).join("");
  openSheet(`
    <div class="sheet-backdrop"></div>
    <div class="sheet streak-sheet" role="dialog" aria-modal="true" aria-label="Reeks">
      <div class="sheet-head"><h3>${icon("flame", "head-ic")} ${dagen(s.days)} op rij</h3>
        <button class="icon-btn" id="close" aria-label="Close">${icon("x")}</button></div>
      <p>${status}</p>
      <ol class="week">${week}</ol>
      <div class="snipper-info">${icon("coffee")}<div><strong>Snipperdagen: ${s.bank} van ${SNIPPER_MAX}</strong>
        <small>Every ${SNIPPER_EVERY} days in a row earns a snipperdag, a day off. Miss a day and one is used
        automatically.</small></div></div>
    </div>`);
}

function openLessonSheet(l) {
  const open = isUnlocked(l);
  const done = state.done[l.id];
  const kind = { ontknoping: `${icon("starFill")} Ontknoping (unit finale)`, exam: `${icon("cap")} Exam practice`, warmup: "Warm-up · skippable" }[l.kind];
  const sheet = openSheet(`
    <div class="sheet-backdrop"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(l.title)}">
      <p class="muted small">Les ${l.id} · ${l.minutes ?? "?"} min${kind ? ` · ${kind}` : ""}</p>
      <h3>${esc(l.title)}</h3>
      ${l.languagePoint ? `<p>${inline(l.languagePoint)}</p>` : ""}
      ${l.knm ? `<p class="knm"><strong>KNM</strong> ${inline(l.knm)}</p>` : ""}
      ${done ? `<p class="muted small">Done${done.mistakes ? ` · ${done.mistakes} mistake${done.mistakes > 1 ? "s" : ""}` : " · no mistakes"}</p>` : ""}
      <button class="btn primary" ${open ? "" : "disabled"} id="go">${open ? (done ? "Opnieuw spelen" : "Start") : `${icon("lock")} Locked — finish the lesson before it`}</button>
    </div>`);
  sheet.querySelector("#go").addEventListener("click", () => { location.hash = `#/lesson/${l.id}`; });
}

async function startLesson(id) {
  const entry = course.lessons.find((l) => l.id === id);
  if (!entry || !isUnlocked(entry)) { location.hash = "#/path"; return; }
  await playLesson(app, id, entry);
}

export function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 1800);
}

initStreak();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshStreakPill();
});

loadCourse()
  .then(() => {
    reminders.initReminders();
    route();
    hideSplash();
  })
  .catch((err) => {
    hideSplash();
    app.innerHTML = `<main class="screen"><div class="card"><h2>Couldn't load the course</h2>
      <p>${esc(err.message)}</p><p class="small">In a browser, serve the project folder over HTTP (not file://),
      e.g. <code>python3 -m http.server</code>, and open <code>/app/</code>.</p></div></main>`;
  });
