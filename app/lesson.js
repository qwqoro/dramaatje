import { course, fill, loadLesson, markDone, isUnlocked, state, metCast } from "./state.js";
import { recordDay } from "./streak.js";
import * as reminders from "./reminders.js";
import { esc, inline, block } from "./md.js";
import * as sfx from "./sounds.js";
import { icon } from "./icons.js";
import { isJumbo } from "./emoji.js";
import { hue, avatarSlug, initials } from "./people.js";
import { whenClosed, personAttr } from "./contact.js";
import { contactFor } from "./contact-notes.js";
import { openSheet } from "./sheet.js";

let session = 0;
let fast = false;
let skip = null;

// Resolves true when the learner tapped the chat to skip ahead, false when the time simply ran out. While someone's
// contact card is open (contact.js), the chat holds still and goes on once it's closed.
const wait = (ms) => new Promise((resolve) => {
  const t = setTimeout(() => done(false), fast ? Math.min(ms, 120) : ms);
  function done(skipped) { clearTimeout(t); skip = null; whenClosed().then(() => resolve(skipped)); }
  skip = () => done(true);
});

// People type their messages on a phone keyboard: a long dash (— or –) shows as the plain "-" they'd really type.
// Display only: the lesson data (and the audio looked up by it) keeps the original text. Same length, so highlight
// ranges still line up.
const typed = (s) => String(s ?? "").replace(/[—–]/g, "-");
const typedTaps = (taps = []) => taps.map((t) => ({ ...t, term: typed(t.term) }));

const stripMd = (s) => String(s ?? "").replace(/\\\*/g, "\u0000").replace(/\*+/g, "").replace(/\u0000/g, "*");
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- recorded audio (AI-generated voices) ----------
// audio/voice/manifest.json: voice messages. audio/tts/lessons/<id>.json: character texts ("m", keyed by sender +
// text) and the player's lines ("p", keyed by text). audio/tts/taps.json: tappable words. Each entry holds the file
// per variant: "default", or "hij"/"zij" when the line depends on the player's voice choice (or is spoken by the
// player). In the recordings the player is always called "Sam". A line with the player's country ({land}) has one
// recording per country in the onboarding list, keyed "hij:<land>" / "zij:<land>" ("hij:" / "zij:" when no country
// was picked); a country without one falls back to the browser's speech.
// No slow files exist: slow mode plays the same file at 0.75x with the pitch kept.

const player = new Audio();
player.preservesPitch = true;
const canPlayOpus = player.canPlayType('audio/webm; codecs="opus"') !== "";
let voiceManifest = null;
let tapsManifest = null;
let textManifest = {};
let lessonId = null;
let playingBtn = null;
let slowMode = false;

async function getJson(url, fallback) {
  try {
    const res = await fetch(url);
    return res.ok ? await res.json() : fallback;
  } catch {
    return fallback;
  }
}

async function loadAudioManifests(id) {
  voiceManifest ??= await getJson("../audio/voice/manifest.json", {});
  tapsManifest ??= await getJson("../audio/tts/taps.json", {});
  textManifest = await getJson(`../audio/tts/lessons/${id}.json`, { m: {}, p: {} });
}

const pick = (variants) => variants && (variants[state.profile?.pronoun] || variants.default || Object.values(variants)[0]);

// The recording for a voice message, in the version that matches the player's hij/zij (meneer/mevrouw).
const voiceFile = (it) => pick(voiceManifest?.[lessonId]?.[it.id]?.files);

// The recording behind a 🔊 button: a character's text (it.sender set) or the player's own line (no sender).
function textFile(it) {
  const text = it.text || it.photoText || "";
  const variants = it.sender ? textManifest.m?.[`${it.sender}\u0001${text}`] : textManifest.p?.[text];
  if (text.includes("{land}")) return variants?.[`${state.profile?.pronoun}:${state.profile?.land || ""}`];
  return pick(variants);
}

// m:ss, e.g. 0:07 or 1:02.
function clock(s) {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function stopAudio() {
  vmRelease();
  player.pause();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  playingBtn?.classList.remove("playing");
  playingBtn = null;
}

player.addEventListener("ended", () => {
  const vm = vmActive;
  stopAudio();
  // Like a chat app: a voice message that has played to the end jumps back to the start.
  if (vm) { vm._pos = 0; vmRender(vm); }
});
// Leaving the lesson (✕, back button) stops whatever is playing.
window.addEventListener("hashchange", stopAudio);

// Play a recorded file, or fall back to browser speech. A second tap on the same button stops it.
function play(path, fallbackText, button, rate = slowMode ? 0.75 : 1) {
  const same = button && playingBtn === button && !player.paused;
  stopAudio();
  if (same) return;
  if (!path || !canPlayOpus) return speak(fallbackText, rate);
  player.src = `../${path}`;
  player.defaultPlaybackRate = player.playbackRate = rate;
  playingBtn = button || null;
  playingBtn?.classList.add("playing");
  player.play().catch(() => { stopAudio(); speak(fallbackText, rate); });
}

// ---------- speech (browser TTS for everything without a recording) ----------

// The text as it should be read aloud: no markdown, no emoji. Empty if it's only a stage direction or an English
// note in brackets, e.g. "*(splash, then silence)*".
function speakable(text) {
  if (!/[\p{L}\p{N}]/u.test(String(text ?? "").replace(/\*?\([^)]*\)\*?/g, ""))) return "";
  return stripMd(fill(text)).replace(/\p{Extended_Pictographic}️?/gu, "");
}

// Whether a 🔊 button would play anything: a recording, or words (or numbers) the browser can read aloud.
// Messages that are only emoji or a stage direction get no button.
const hasSound = (it) => !!textFile(it) || !!speakable(it.text || it.photoText || "");

function utterance(text, rate) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "nl-NL";
  u.rate = rate;
  const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith("nl"));
  if (v) u.voice = v;
  return u;
}

function speak(text, rate = slowMode ? 0.75 : 1) {
  if (!("speechSynthesis" in window)) return;
  const t = speakable(text);
  if (!t) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance(t, rate));
}

// ---------- voice messages ----------
// Built like a chat app's: play/pause, a waveform that fills in as it plays with a knob at the current spot, the
// time so far against the total, and a 1× / 0.75× speed pill. Tap or drag anywhere on the waveform to jump there
// (it starts playing from that point when you let go); arrow keys move 2 seconds. The waveform is the recording's
// real loudness, decoded in the browser; until that's ready (or if it can't be decoded) it shows a stand-in shape.

const BARS = 34;
const peaksCache = new Map(); // file → Promise of BARS heights (0–1), or null
let vmActive = null; // the voice message (.vm element) that owns the player right now
let vmRaf = 0;

function standInBars(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const out = [];
  let prev = 0.5;
  for (let i = 0; i < BARS; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    prev = prev * 0.45 + (0.2 + (h % 1000) / 1250) * 0.55;
    out.push(prev);
  }
  return out;
}

function loadPeaks(file) {
  if (!peaksCache.has(file)) {
    peaksCache.set(file, (async () => {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const data = await (await fetch(`../${file}`)).arrayBuffer();
      const audio = await new OAC(1, 1, 44100).decodeAudioData(data);
      const ch = audio.getChannelData(0);
      const step = Math.max(1, Math.floor(ch.length / BARS));
      const rms = [];
      for (let b = 0; b < BARS; b++) {
        let sum = 0;
        for (let i = b * step, end = Math.min(ch.length, i + step); i < end; i++) sum += ch[i] * ch[i];
        rms.push(Math.sqrt(sum / step));
      }
      const max = Math.max(...rms) || 1;
      return rms.map((r) => 0.1 + 0.9 * Math.sqrt(r / max));
    })().catch(() => null));
  }
  return peaksCache.get(file);
}

const barsHtml = (heights) => heights.map((v) => `<i style="--v:${v.toFixed(2)}"></i>`).join("");

function vmMarkup(it) {
  const dur = voiceFile(it)?.duration || seconds(it.voice.duration);
  const bars = barsHtml(standInBars(`${lessonId}/${it.id}`));
  return `<div class="vm" data-dur="${dur}">
      <button class="vm-play" aria-label="Spraakbericht afspelen">${icon("play")}</button>
      <div class="vm-main">
        <div class="vm-track" role="slider" tabindex="0" aria-label="Positie in het spraakbericht"
          aria-valuemin="0" aria-valuemax="${Math.round(dur)}" aria-valuenow="0" aria-valuetext="0:00">
          <div class="vm-bars">${bars}</div><div class="vm-bars vm-played" aria-hidden="true">${bars}</div>
          <div class="vm-knob"></div>
        </div>
        <div class="vm-info"><span class="vm-time">${clock(dur)}</span>
          <button class="vm-rate" aria-label="Afspeelsnelheid">${slowMode ? "0.75×" : "1×"}</button></div>
      </div>
    </div>`;
}

// Draw a voice message at its current position: played part of the waveform, knob, time.
function vmRender(vm) {
  const pos = Math.min(vm._pos, vm._dur);
  vm.style.setProperty("--p", `${((pos / vm._dur) * 100).toFixed(2)}%`);
  const started = pos > 0.05 || vm === vmActive || vm._drag;
  const time = started ? `${clock(Math.floor(pos))} / ${clock(vm._dur)}` : clock(vm._dur);
  const el = vm.querySelector(".vm-time");
  if (el.textContent !== time) el.textContent = time;
  const track = vm.querySelector(".vm-track");
  track.setAttribute("aria-valuenow", Math.round(pos));
  track.setAttribute("aria-valuetext", clock(Math.floor(pos)));
}

function vmSetPlaying(vm, on) {
  vm.classList.toggle("playing", on);
  const b = vm.querySelector(".vm-play");
  b.innerHTML = icon(on ? "pause" : "play");
  b.setAttribute("aria-label", on ? "Pauzeren" : "Spraakbericht afspelen");
}

function vmTick() {
  const vm = vmActive;
  if (!vm) return;
  if (!vm._drag && !vm._tts) vm._pos = player.currentTime;
  vmRender(vm);
  vmRaf = requestAnimationFrame(vmTick);
}

// Stop the voice message that's playing, keeping its place.
function vmRelease() {
  const vm = vmActive;
  if (!vm) return;
  vmActive = null;
  cancelAnimationFrame(vmRaf);
  if (!vm._tts) vm._pos = player.currentTime;
  vm._tts = false;
  vmSetPlaying(vm, false);
  vmRender(vm);
}

function vmPlay(vm) {
  stopAudio();
  if (vm._pos >= vm._dur - 0.15) vm._pos = 0;
  vmActive = vm;
  vmSetPlaying(vm, true);
  const file = voiceFile(vm._it)?.file;
  if (file && canPlayOpus) {
    const src = new URL(`../${file}`, location.href).href;
    if (player.src !== src) player.src = src;
    player.defaultPlaybackRate = player.playbackRate = slowMode ? 0.75 : 1;
    player.currentTime = vm._pos;
    player.play().catch(() => { if (vmActive === vm) vmSpeak(vm); });
  } else {
    vmSpeak(vm);
  }
  vmTick();
}

// No recording this browser can play: read the transcript aloud instead, from about the same point. Progress
// follows the words as they're spoken.
function vmSpeak(vm) {
  const text = speakable(vm._it.text);
  if (!("speechSynthesis" in window) || !text) return vmRelease();
  let from = Math.floor((vm._pos / vm._dur) * text.length);
  from = from > 0 ? text.lastIndexOf(" ", from) + 1 : 0;
  vm._tts = true;
  const u = utterance(text.slice(from), slowMode ? 0.75 : 1);
  vm._utt = u;
  u.onboundary = (e) => { if (!vm._drag) vm._pos = ((from + e.charIndex) / text.length) * vm._dur; };
  u.onend = () => {
    if (vmActive !== vm || vm._utt !== u) return;
    vmRelease();
    vm._pos = 0;
    vmRender(vm);
  };
  player.pause();
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function vmSeek(vm, pos, startPlaying) {
  vm._pos = clamp(pos, 0, vm._dur);
  vmRender(vm);
  if (vmActive === vm) {
    if (vm._tts) vmSpeak(vm);
    else player.currentTime = vm._pos;
  } else if (startPlaying) {
    vmPlay(vm);
  }
}

function setSlow(on) {
  slowMode = on;
  document.querySelectorAll(".vm-rate").forEach((b) => { b.textContent = on ? "0.75×" : "1×"; });
  document.getElementById("slow")?.setAttribute("aria-pressed", on);
  player.defaultPlaybackRate = player.playbackRate = on ? 0.75 : 1;
  if (vmActive?._tts) vmSpeak(vmActive);
}

function wireVoice(vm, it) {
  vm._it = it;
  vm._dur = +vm.dataset.dur || 1;
  vm._pos = 0;
  vm.addEventListener("click", (e) => e.stopPropagation()); // don't fast-forward the chat
  vm.querySelector(".vm-play").addEventListener("click", () => (vmActive === vm ? stopAudio() : vmPlay(vm)));
  vm.querySelector(".vm-rate").addEventListener("click", () => setSlow(!slowMode));

  const track = vm.querySelector(".vm-track");
  const posAt = (e) => {
    const r = track.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1) * vm._dur;
  };
  track.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    track.setPointerCapture?.(e.pointerId);
    const before = vm._pos;
    vm._drag = true;
    vm.classList.add("dragging");
    vm._pos = posAt(e);
    vmRender(vm);
    const move = (ev) => { vm._pos = posAt(ev); vmRender(vm); };
    const end = (ev) => {
      track.removeEventListener("pointermove", move);
      track.removeEventListener("pointerup", end);
      track.removeEventListener("pointercancel", end);
      vm._drag = false;
      vm.classList.remove("dragging");
      // pointercancel: the browser took the gesture over (a scroll), so put the knob back.
      if (ev.type === "pointercancel") { vm._pos = before; vmRender(vm); return; }
      vmSeek(vm, vm._pos, true);
    };
    track.addEventListener("pointermove", move);
    track.addEventListener("pointerup", end);
    track.addEventListener("pointercancel", end);
  });
  track.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2 }[e.key];
    if (step) { e.preventDefault(); vmSeek(vm, vm._pos + step, false); }
    else if (e.key === "Home") { e.preventDefault(); vmSeek(vm, 0, false); }
    else if (e.key === "End") { e.preventDefault(); vmSeek(vm, vm._dur, false); }
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); vmActive === vm ? stopAudio() : vmPlay(vm); }
  });

  const file = voiceFile(it)?.file;
  if (file) {
    loadPeaks(file).then((peaks) => {
      if (!peaks) return;
      const html = barsHtml(peaks);
      vm.querySelectorAll(".vm-bars").forEach((b) => { b.innerHTML = html; });
    });
  }
}

// ---------- tappable words ----------

function findFree(text, needle, taken) {
  const variants = [needle, needle.replace(/\s*\([^)]*\)/g, "").trim()].filter((v, i, a) => v && a.indexOf(v) === i);
  for (const v of variants) {
    for (const re of [new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(v)}(?![\\p{L}\\p{N}])`, "giu"), new RegExp(escapeRe(v), "giu")]) {
      for (const m of text.matchAll(re)) {
        const s = m.index, e = s + m[0].length;
        if (!taken.some((r) => s < r.e && e > r.s)) return { s, e };
      }
    }
  }
  return null;
}

function tappable(raw, taps = []) {
  const text = stripMd(fill(raw));
  const ranges = [];
  const unmatched = [];
  taps.forEach((t, i) => {
    const parts = fill(t.term).split(/\s*(?:…|\.\.\.)\s*/).filter(Boolean);
    let hit = false;
    for (const p of parts) {
      const r = findFree(text, p, ranges);
      if (r) { ranges.push({ ...r, i }); hit = true; }
    }
    if (!hit) unmatched.push(i);
  });
  ranges.sort((a, b) => a.s - b.s);
  let html = "", pos = 0;
  for (const r of ranges) {
    html += esc(text.slice(pos, r.s)) + `<button class="tap" data-i="${r.i}">${esc(text.slice(r.s, r.e))}</button>`;
    pos = r.e;
  }
  html += esc(text.slice(pos));
  const chips = unmatched.length
    ? `<div class="chips">${unmatched.map((i) => `<button class="tap chip" data-i="${i}">${esc(fill(taps[i].term))}</button>`).join("")}</div>`
    : "";
  return { html: html.replace(/\n/g, "<br>"), chips };
}

function bindTaps(el, taps) {
  el.querySelectorAll(".tap").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    showGloss(b, taps[+b.dataset.i]);
  }));
}

function showGloss(anchor, tap) {
  document.querySelector(".gloss")?.remove();
  const g = document.createElement("div");
  g.className = "gloss";
  g.innerHTML = `<div><strong>${esc(fill(tap.term))}</strong> <button class="icon-btn mini" aria-label="Listen">${icon("volume")}</button></div>
    ${tap.gloss ? `<div>${inline(fill(tap.gloss))}</div>` : ""}`;
  document.body.append(g);
  const r = anchor.getBoundingClientRect();
  const w = g.offsetWidth;
  g.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  g.style.top = `${r.top - g.offsetHeight - 8 < 8 ? r.bottom + 8 : r.top - g.offsetHeight - 8}px`;
  const btn = g.querySelector("button");
  btn.addEventListener("click", (e) => { e.stopPropagation(); play(pick(tapsManifest?.[tap.term]), tap.term, btn); });
  setTimeout(() => document.addEventListener("click", () => g.remove(), { once: true }), 0);
}

// ---------- rendering chat items ----------

// Lesson photos (AI-generated) live in img/; the lesson's photoBriefs map each slot to its file.
// If a file is missing, the old text stand-in shows instead. "Text in the photo" sits behind a Tekst button,
// so the learner can try reading the photo first.
let photoFiles = {};

function standIn(photo, label, photoText) {
  return `<div class="photo stand-in"><span class="photo-icon">${icon(photo?.kind === "screenshot" ? "image" : "camera")}</span>
    <div><small>${label}${photo?.slot ? ` ${photo.slot}` : ""}</small>${photo?.description ? `<div>${esc(fill(photo.description))}</div>` : ""}
    ${photoText ? `<div class="photo-text">${inline(fill(photoText))}</div>` : ""}</div></div>`;
}

function photoCard(photo, photoText) {
  if (!photo && !photoText) return "";
  const label = photo?.kind === "screenshot" ? "Screenshot" : "Foto";
  const file = photo?.slot && photoFiles[photo.slot];
  if (!file) return standIn(photo, label, photoText);
  const alt = esc(fill(photo.description || label));
  return `<figure class="photo-img"><img src="../${file}" alt="${alt}" decoding="async">
    ${photoText ? `<figcaption><button class="mini-btn photo-text-btn">Tekst</button><div class="photo-text" hidden>${inline(fill(photoText))}</div></figcaption>` : ""}
    ${standIn(photo, label, photoText)}</figure>`;
}

// One set of listeners for every photo, wherever it's rendered (bubbles, cards, the dock). Capture phase, so a tap
// on a photo doesn't also fast-forward the chat.
document.addEventListener("error", (e) => {
  if (e.target.matches?.(".photo-img img")) e.target.closest(".photo-img").classList.add("missing");
}, true);
document.addEventListener("click", (e) => {
  const img = e.target.closest?.(".photo-img img");
  const textBtn = e.target.closest?.(".photo-text-btn");
  if (!img && !textBtn) return;
  e.stopPropagation();
  if (textBtn) {
    const t = textBtn.nextElementSibling;
    t.hidden = !t.hidden;
    return;
  }
  const box = document.createElement("div");
  box.className = "lightbox";
  box.innerHTML = `<img src="${img.getAttribute("src")}" alt="${img.alt}">`;
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (k) => { if (k.key === "Escape") close(); };
  box.addEventListener("click", (c) => { c.stopPropagation(); close(); });
  document.addEventListener("keydown", onKey);
  document.body.append(box);
}, true);

function enBlock(en) {
  return en ? `<div class="en" hidden>${inline(fill(en))}</div>` : "";
}

function wireBubble(el, it, taps = it.taps) {
  el.querySelector(".en-btn:not(.transcript-btn)")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const en = el.querySelector(".en");
    if (en) en.hidden = !en.hidden;
  });
  el.querySelector(".transcript-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const text = el.querySelector(".text");
    text.hidden = !text.hidden;
  });
  el.querySelectorAll(".speak").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    play(textFile(it), it.text || it.photoText || "", b);
  }));
  const vm = el.querySelector(".vm");
  if (vm) wireVoice(vm, it);
  bindTaps(el, taps || []);
}

// ---------- where a message happens, and group-chat profile pictures ----------
// "group" chat, "direct" chat (DM), or "spoken" out loud in the room. A message without a channel belongs to the
// lesson's main setting: the first part of its Chat line ("Group …", "Team …", "DM …", "Scene: …", "Home, with …").
let mainSetting = "direct";

function lessonSetting(chatInfo) {
  const first = stripMd(chatInfo || "").split(" · ")[0].trim();
  if (/^(new )?(group|team)\b/i.test(first)) return "group";
  if (/^(scene|home)\b/i.test(first)) return "spoken";
  return "direct";
}

function where(it) {
  if (it.where) return it.where;
  if (/\((live|thuis)\)/.test(it.sender || "")) return "spoken";
  const ch = it.channel;
  if (!ch) return mainSetting;
  if (ch === "DM" || ch === "tekst") return "direct";
  if (ch === "groep" || ch === "buurtapp") return "group";
  // Any other channel is a group's name when the message has a clock time ("Trapkracht"), or a place ("thuis").
  return it.time ? "group" : "spoken";
}

const avatarMissing = new Set();

// A profile picture (or initials). Tapping it opens the person's contact card. In chat bubbles it sits beside the
// name, which is the real button for screen readers; the DM header's picture (button: true) is a button itself.
function avatar(sender, cls = "", { button = false } = {}) {
  const slug = avatarSlug(sender);
  const img = slug && !avatarMissing.has(slug) ? `<img src="../img/avatars/${slug}.jpg" alt="" data-slug="${slug}">` : "";
  const attrs = `class="avatar${cls ? ` ${cls}` : ""}" style="--h:${hue(slug || sender)}"${personAttr(sender)}`;
  const inner = `<span>${esc(initials(sender))}</span>${img}`;
  const card = button && contactFor(sender);
  return card ? `<button type="button" ${attrs} aria-label="Contactinfo: ${esc(fill(card.name))}">${inner}</button>`
    : `<div ${attrs} aria-hidden="true">${inner}</div>`;
}

// A sender's name, as a button that opens their contact card (plain text for senders who don't have one).
function who(sender) {
  const name = esc(fill(sender));
  const attr = personAttr(sender);
  return attr ? `<button type="button" class="person"${attr}>${name}</button>` : name;
}

// The person on the other end of a DM lesson, for the picture at the top: whoever sends the most direct messages.
function dmContact(L) {
  if (mainSetting !== "direct") return null;
  const count = new Map();
  for (const it of L.chat) {
    if (it.type !== "message" || where(it) !== "direct") continue;
    const slug = avatarSlug(it.sender);
    const c = count.get(slug) || { sender: it.sender, n: 0 };
    c.n++;
    count.set(slug, c);
  }
  return [...count.values()].sort((a, b) => b.n - a.n)[0]?.sender || null;
}

// No picture yet: remember, so the rest of the session doesn't ask for it again, and keep the initials.
document.addEventListener("error", (e) => {
  if (!e.target.matches?.(".avatar img")) return;
  avatarMissing.add(e.target.dataset.slug);
  e.target.remove();
}, true);

// A run of group messages from one person shows the avatar and name once, on the first message, as chat apps do.
function groupLead(chat, it) {
  if (where(it) !== "group") return null;
  const run = chat._run;
  return { cont: !!run && run.sender === it.sender && run.where === "group" };
}

const senderColor = (sender) => `hsl(${hue(avatarSlug(sender) || sender)} 55% 42%)`;

function renderItem(chat, it) {
  const el = document.createElement("div");
  let taps = it.taps;
  if (it.type === "message") {
    taps = typedTaps(it.taps);
    const t = tappable(typed(it.text), taps);
    const group = groupLead(chat, it);
    el.className = `msg npc${group ? " in-group" : ""}${group?.cont ? " cont" : ""}`;
    // The row under the bubble: Transcript, EN, 🔊 and the time. Left out when there's nothing to put in it.
    const meta = [
      it.voice && it.text ? `<button class="en-btn transcript-btn">Transcript</button>` : "",
      it.en ? `<button class="en-btn">EN</button>` : "",
      it.text && !it.voice && hasSound(it) ? `<button class="speak mini-btn" aria-label="Listen">${icon("volume")}</button>` : "",
      it.time ? `<span class="time">${esc(it.time)}</span>` : "",
    ].join("");
    el.innerHTML = `
      ${group ? (group.cont ? `<div class="avatar-gap"></div>` : avatar(it.sender)) : ""}
      <div class="msg-col">
      ${it.stageNote ? `<div class="stage">${esc(it.stageNote)}</div>` : ""}
      <div class="bubble">
        ${group?.cont ? "" : `<div class="sender" style="color:${senderColor(it.sender)}">${who(it.sender)}${it.channel ? ` <span class="badge">${esc(it.channel)}</span>` : ""}</div>`}
        ${photoCard(it.photo, it.photoText)}
        ${it.voice ? vmMarkup(it) : ""}
        ${it.text ? `<div class="text${!it.voice && isJumbo(stripMd(fill(it.text))) ? " jumbo" : ""}"${it.voice ? " hidden" : ""}>${t.html}${t.chips}</div>` : t.chips}
        ${meta ? `<div class="meta">${meta}</div>` : ""}
        ${enBlock(it.en)}
      </div></div>`;
    chat._run = { sender: it.sender, where: where(it) };
  } else if (it.type === "system") {
    const t = tappable(it.text, it.taps);
    chat._run = null;
    el.className = "sys";
    el.innerHTML = `<span>${t.html}</span>${t.chips}${it.en ? ` <button class="en-btn">EN</button>` : ""}${enBlock(it.en)}`;
  } else {
    const cls = { intro: "intro-card", scene: "scene", sceneCut: "scene", event: "event", narration: "narration" }[it.type] || "event";
    chat._run = null;
    el.className = cls;
    el.innerHTML = `${it.type === "sceneCut" ? "<small>Scene cut</small>" : ""}<div>${inline(fill(it.text))}</div>
      ${photoCard(it.photo, it.photoText)}
      ${it.taps?.length ? tappable("", it.taps).chips : ""}
      ${it.en ? `<button class="en-btn">EN</button>${enBlock(it.en)}` : ""}`;
  }
  chat.append(el);
  wireBubble(el, it, taps);
  el.scrollIntoView({ block: "end", behavior: "smooth" });
  if (it.type === "message") sfx.received();
  return el;
}

// ---------- pacing: the beat before a character's message, and what they're doing meanwhile ----------

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const jitter = (ms) => Math.round(ms * (0.85 + Math.random() * 0.3));

function seconds(d) {
  if (typeof d === "number") return d;
  const m = /(\d+):(\d+)/.exec(d || "");
  return m ? +m[1] * 60 + +m[2] : 10;
}

// What the character is doing before the message appears, and for how long (ms). Recording and photos
// take longer than typing; speech in the room needs only a short pause.
function activity(it) {
  const len = stripMd(it.text || "").length;
  if (where(it) === "spoken") return { kind: "talk", label: "", ms: clamp(500 + len * 14, 800, 2000) };
  if (it.voice) {
    const secs = seconds(voiceFile(it)?.duration ?? it.voice.duration);
    return { kind: "voice", label: "neemt een spraakbericht op", ms: clamp(1400 + secs * 110, 2000, 3600) };
  }
  if (it.photo) return { kind: "photo", label: "stuurt een foto", ms: 2000 + Math.min(900, len * 10) };
  return { kind: "text", label: "typt", ms: clamp(600 + len * 22, 1000, 2900) };
}

// The pause before the character starts: reading what was just said, or carrying on after their own message.
function beat(it, prev) {
  if (!prev) return 300;
  if (prev.type === "turn") return 800;
  if (prev.type === "message" && prev.sender === it.sender) return 350;
  return 750;
}

function typingIndicator(chat, it, act) {
  const el = document.createElement("div");
  const group = groupLead(chat, it);
  el.className = `msg npc typing is-${act.kind}${group ? " in-group" : ""}${group?.cont ? " cont" : ""}`;
  const dots = `<span></span><span></span><span></span>`;
  const inner = { voice: `<span class="rec"></span>${icon("mic")}`, photo: `${icon("camera")}${dots}` }[act.kind] || dots;
  el.innerHTML = `${group ? (group.cont ? `<div class="avatar-gap"></div>` : avatar(it.sender)) : ""}
    <div class="msg-col">${act.label ? `<div class="typing-who">${esc(fill(it.sender))} ${act.label}…</div>` : ""}
    <div class="bubble">${inner}</div></div>`;
  chat.append(el);
  el.scrollIntoView({ block: "end" });
  return el;
}

// The player's own message, once they've picked or built the right answer. en: its English translation, behind an
// EN button like the characters' messages.
function playerBubble(chat, text, taps, photos = [], en = "") {
  const el = document.createElement("div");
  el.className = "msg me";
  const shownTaps = typedTaps(taps || []);
  const t = tappable(typed(text), shownTaps);
  el.innerHTML = `<div class="bubble">${photos.map((p) => photoCard(p)).join("")}<div class="text">${t.html}</div>${t.chips}
    <div class="meta">${en ? `<button class="en-btn">EN</button>` : ""}${hasSound({ text }) ? `<button class="speak mini-btn" aria-label="Listen">${icon("volume")}</button>` : ""}<span class="time read" aria-label="Gelezen">${icon("checkCheck")}</span></div>
    ${enBlock(en)}</div>`;
  chat._run = null;
  chat.append(el);
  wireBubble(el, { text, taps: taps || [] }, shownTaps);
  el.scrollIntoView({ block: "end", behavior: "smooth" });
  sfx.sent();
  return el;
}

function note(chat, html, kind = "ok") {
  const el = document.createElement("div");
  el.className = `note ${kind}`;
  el.innerHTML = html;
  chat.append(el);
  el.scrollIntoView({ block: "end", behavior: "smooth" });
}

// ---------- turns ----------

function withHighlights(raw, ranges = []) {
  let html = "", pos = 0;
  for (const [s, e] of [...ranges].sort((a, b) => a[0] - b[0])) {
    html += esc(fill(raw.slice(pos, s))) + `<mark>${esc(fill(raw.slice(s, e)))}</mark>`;
    pos = e;
  }
  return html + esc(fill(raw.slice(pos)));
}

function promptHtml(turn, fallback) {
  const lines = turn.prompt?.length ? turn.prompt : [fallback];
  const photos = (turn.photos || []).map((p) => photoCard(p)).join("");
  return `<div class="prompt">${lines.map((p) => `<div>${inline(fill(p))}</div>`).join("")}${photos}</div>`;
}

const HEAD = {
  soft: `${icon("approx")} Goed Nederlands, maar niet wat je hier bedoelt.`,
  wrong: `${icon("x")} Nog niet.`,
};
const okNote = (md) => `${icon("check")} <span>${inline(fill(md))}</span>`;

function feedbackPanel(dock, html, kind) {
  dock.querySelector(".feedback")?.remove();
  const f = document.createElement("div");
  f.className = `feedback ${kind}`;
  f.innerHTML = html;
  dock.prepend(f);
}

// A character's reaction to a wrong answer: a short beat, the typing indicator, then the message. Cancelled if the
// learner picks the right answer first, or leaves the lesson.
function queueReaction(chat, reaction, ctx) {
  const r = { type: "message", sender: reaction.who, text: reaction.text, taps: reaction.taps };
  // Typed or said out loud, in the same chat as the message it reacts to.
  if (ctx.lastMsg) r.where = where(ctx.lastMsg);
  const act = activity(r);
  const d = (ms) => (fast ? Math.min(ms, 120) : ms);
  const p = { el: null, t: 0 };
  p.cancel = () => { clearTimeout(p.t); p.el?.remove(); };
  p.t = setTimeout(() => {
    if (!chat.isConnected) return;
    p.el = typingIndicator(chat, r, act);
    p.t = setTimeout(() => {
      p.el.remove();
      if (chat.isConnected) renderItem(chat, r);
    }, d(jitter(Math.min(act.ms, 1600))));
  }, d(450));
  return p;
}

function chooseTurn(chat, dock, turn, ctx) {
  return new Promise((resolve) => {
    let pending = null;
    dock.innerHTML = `${promptHtml(turn, "Kies je antwoord")}<div class="options"></div>`;
    const box = dock.querySelector(".options");
    for (const o of shuffle(turn.options)) {
      const b = document.createElement("button");
      b.className = "option";
      b.innerHTML = withHighlights(typed(o.text));
      b.addEventListener("click", () => {
        if (o.verdict === "correct") {
          pending?.cancel();
          dock.innerHTML = "";
          playerBubble(chat, o.text, turn.sentMessageTaps, turn.photos, o.en);
          if (o.feedback) note(chat, okNote(o.feedback), "ok");
          resolve();
          return;
        }
        ctx.mistakes++;
        (o.verdict === "soft" ? sfx.soft : sfx.wrong)();
        b.disabled = true;
        b.classList.add(o.verdict);
        b.innerHTML = withHighlights(typed(o.text), o.highlightRanges);
        const head = HEAD[o.verdict] || HEAD.wrong;
        const hl = o.highlight && !o.highlightRanges?.length ? `<div class="small"><strong>${inline(fill(o.highlight))}</strong></div>` : "";
        feedbackPanel(dock, `<strong>${head}</strong>${hl}<div>${inline(fill(o.feedback))}</div>`, o.verdict);
        if (o.reaction) {
          pending?.cancel();
          pending = queueReaction(chat, o.reaction, ctx);
        }
      });
      box.append(b);
    }
  });
}

const norm = (s) => fill(s).toLowerCase().replace(/[.,!?;:"“”„()…]/g, " ").replace(/\s+/g, " ").trim();

// The tiles that make up an accepted answer, in order: what the hint reveals. Tiles that are only punctuation are
// left out (the check ignores punctuation too). null if no accepted answer can be laid out from the tiles.
function tileSequence(turn) {
  const tiles = turn.tiles.map((t) => ({ t, k: norm(t).replace(/ /g, "") }));
  for (const a of turn.accepted) {
    const used = tiles.map(() => false);
    const seq = [];
    const fit = (rest) => {
      if (!rest) return true;
      const options = tiles.map((_, i) => i)
        .filter((i) => !used[i] && tiles[i].k && rest.startsWith(tiles[i].k))
        .sort((i, j) => tiles[j].k.length - tiles[i].k.length);
      for (const i of options) {
        used[i] = true;
        seq.push(tiles[i].t);
        if (fit(rest.slice(tiles[i].k.length))) return true;
        seq.pop();
        used[i] = false;
      }
      return false;
    };
    if (fit(norm(a.text).replace(/ /g, ""))) return seq;
  }
  return null;
}

const HINT_AFTER = 3; // wrong tries before the hint button appears

function buildTurn(chat, dock, turn, ctx) {
  return new Promise((resolve) => {
    const joiner = turn.accepted[0].text.includes(" ") ? " " : "";
    let picked = [];
    let wrongTries = 0;
    let hintShown = 0;
    let dragEndedAt = 0;
    let focusItem = null;
    const bank = shuffle(turn.tiles.map((t, i) => ({ t, i })));
    const hintSeq = tileSequence(turn) || turn.accepted[0].text.split(/\s+/);
    dock.innerHTML = `${promptHtml(turn, "Bouw de zin")}
      ${(turn.notes || []).map((n) => `<div class="muted small">${inline(fill(n))}</div>`).join("")}
      <div class="hint-box" hidden></div>
      <div class="answer" aria-live="polite"></div><div class="bank"></div>
      <div class="row">
        <button class="btn ghost hint-btn" id="hint" aria-label="Hint" title="Hint" hidden>${icon("bulb")}</button>
        <button class="btn ghost" id="clear">Wissen</button><button class="btn primary" id="check" disabled>Controleer</button>
      </div>`;
    const answer = dock.querySelector(".answer");
    const bankEl = dock.querySelector(".bank");
    const check = dock.querySelector("#check");
    const hintBtn = dock.querySelector("#hint");
    const hintBox = dock.querySelector(".hint-box");
    const justDragged = () => performance.now() - dragEndedAt < 350;

    function draw() {
      answer.innerHTML = picked.length ? "" : `<span class="muted small">Tik of sleep de woorden…</span>`;
      bankEl.innerHTML = "";
      for (const p of picked) {
        const b = document.createElement("button");
        b.className = "tile in";
        b.textContent = fill(p.t);
        b.addEventListener("click", () => { if (justDragged()) return; picked = picked.filter((x) => x !== p); draw(); });
        b.addEventListener("pointerdown", (e) => startDrag(e, b, p));
        // Keyboard: arrow keys move a tile left or right within the answer.
        b.addEventListener("keydown", (e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const i = picked.indexOf(p);
          const j = clamp(i + step, 0, picked.length - 1);
          if (i === j) return;
          picked.splice(i, 1);
          picked.splice(j, 0, p);
          focusItem = p;
          draw();
        });
        answer.append(b);
        if (focusItem === p) b.focus();
      }
      focusItem = null;
      for (const p of bank) {
        const b = document.createElement("button");
        b.className = "tile";
        b.textContent = fill(p.t);
        b.disabled = picked.includes(p);
        b.addEventListener("click", () => { if (justDragged()) return; picked.push(p); draw(); });
        b.addEventListener("pointerdown", (e) => startDrag(e, b, p));
        bankEl.append(b);
      }
      check.disabled = !picked.length;
    }

    // Drag a tile to put it exactly where you want it: along the answer to change the order, from the bank into a
    // gap in the answer, or out of the answer to send it back. A plain tap still adds or removes, as before.
    function startDrag(e, el, item) {
      if (e.button > 0 || el.disabled) return;
      const sx = e.clientX, sy = e.clientY;
      const fromAnswer = el.parentElement === answer;
      let ghost = null, slot = null, dx = 0, dy = 0;

      const overAnswer = (x, y) => {
        const r = answer.getBoundingClientRect();
        return x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 24 && y <= r.bottom + 16;
      };
      // Where the tile would land: before the first tile that's on a later line, or on this line to the right.
      const placeSlot = (x, y) => {
        const tiles = [...answer.querySelectorAll(".tile.in:not(.lifted)")];
        const before = tiles.find((t) => {
          const r = t.getBoundingClientRect();
          return y < r.top || (y <= r.bottom && x < r.left + r.width / 2);
        });
        if (before) { if (slot.nextElementSibling !== before) answer.insertBefore(slot, before); }
        else if (answer.lastElementChild !== slot) answer.append(slot);
      };
      const move = (ev) => {
        if (!ghost) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
          const r = el.getBoundingClientRect();
          dx = sx - r.left;
          dy = sy - r.top;
          ghost = el.cloneNode(true);
          ghost.classList.add("ghost");
          ghost.style.width = `${r.width}px`;
          document.body.append(ghost);
          slot = document.createElement("span");
          slot.className = "tile slot";
          slot.textContent = el.textContent;
          el.classList.add("lifted");
        }
        ghost.style.transform = `translate(${ev.clientX - dx}px, ${ev.clientY - dy}px) rotate(-2deg)`;
        if (overAnswer(ev.clientX, ev.clientY)) placeSlot(ev.clientX, ev.clientY);
        else slot.remove();
      };
      const end = (ev) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        if (!ghost) return; // just a tap: the click handler does the rest
        dragEndedAt = performance.now();
        ghost.remove();
        if (ev.type !== "pointercancel" && slot.isConnected) {
          const at = [...answer.children].filter((c) => c === slot || (c.matches(".tile.in") && !c.matches(".lifted"))).indexOf(slot);
          picked = picked.filter((x) => x !== item);
          picked.splice(at, 0, item);
        } else if (ev.type !== "pointercancel" && fromAnswer) {
          picked = picked.filter((x) => x !== item); // dragged out of the answer: back to the bank
        }
        draw();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    }

    // After a few wrong tries, a hint button: each tap shows one more tile of the answer, in order.
    function showHint() {
      hintShown = Math.min(hintShown + 1, hintSeq.length);
      const done = hintShown >= hintSeq.length;
      hintBox.hidden = false;
      hintBox.innerHTML = `${icon("bulb")}<span>${done ? "The answer:" : "It starts with:"}</span>
        ${hintSeq.slice(0, hintShown).map((t) => `<span class="tile mini">${esc(fill(t))}</span>`).join("")}${done ? "" : `<span class="muted">…</span>`}`;
      hintBtn.disabled = done;
      hintBtn.title = done ? "That's the whole answer" : "Show one more word";
    }
    hintBtn.addEventListener("click", showHint);

    draw();
    dock.querySelector("#clear").addEventListener("click", () => { picked = []; draw(); });
    check.addEventListener("click", () => {
      const built = picked.map((p) => p.t).join(joiner);
      const nb = norm(built);
      const hit = turn.accepted.find((a) => norm(a.text) === nb || norm(a.text).replace(/ /g, "") === nb.replace(/ /g, ""));
      if (hit) {
        dock.innerHTML = "";
        playerBubble(chat, hit.text, undefined, turn.photos, hit.en);
        if (hit.note) note(chat, okNote(hit.note), "ok");
        resolve();
        return;
      }
      ctx.mistakes++;
      wrongTries++;
      if (wrongTries >= HINT_AFTER && hintBtn.hidden) {
        hintBtn.hidden = false;
        hintBtn.classList.add("pop");
      }
      let best = null;
      for (const wb of turn.wrongBuilds) {
        for (const att of wb.attempts) {
          const a = norm(att);
          if (a && nb.includes(a) && (!best || a.length > best.len)) best = { wb, len: a.length };
        }
      }
      if (best) {
        const kind = best.wb.soft ? "soft" : "wrong";
        sfx[kind]();
        feedbackPanel(dock, `<strong>${HEAD[kind]}</strong>
          <div class="small"><mark>${inline(fill(best.wb.highlight))}</mark></div><div>${inline(fill(best.wb.feedback))}</div>`, kind);
      } else {
        sfx.wrong();
        feedbackPanel(dock, `<strong>${HEAD.wrong}</strong><div>Check the word order, and whether you need every tile — sometimes one is left over.</div>`, "wrong");
      }
    });
  });
}

// ---------- lesson flow ----------

export async function playLesson(root, id, entry) {
  const token = ++session;
  stopAudio();
  const L = await loadLesson(id);
  lessonId = L.id;
  mainSetting = lessonSetting(L.chatInfo);
  photoFiles = Object.fromEntries((L.photoBriefs?.slots || []).map((s) => [s.slot, s.file]));
  await loadAudioManifests(L.id);
  const turnsTotal = L.chat.filter((i) => i.type === "turn").length;
  const ctx = { mistakes: 0, turnsDone: 0 };
  const badge = { ontknoping: icon("starFill", "badge-ic"), exam: icon("cap", "badge-ic") }[L.kind] || "";
  const contact = dmContact(L);

  root.classList.add("lesson-mode");
  root.innerHTML = `
    <header class="topbar lesson-top">
      <a class="icon-btn" href="#/path" aria-label="Close lesson">${icon("x")}</a>
      ${contact ? avatar(contact, "head-avatar", { button: true }) : ""}
      <div class="lesson-title"><strong>${badge}${esc(L.title)}</strong><small>${esc(stripMd(L.chatInfo || ""))}</small></div>
      <button class="icon-btn" id="slow" aria-pressed="${slowMode}" aria-label="Slow audio (0.75×)" title="Slow audio (0.75×)">${icon("snail")}</button>
      <button class="icon-btn" id="speed" aria-pressed="${fast}" aria-label="Fast mode" title="Fast mode">${icon("fast")}</button>
      <button class="icon-btn" id="cheat" aria-label="Spiekbriefje" title="Spiekbriefje">${icon("book")}</button>
    </header>
    <div class="progress"><div class="bar"></div></div>
    <main class="chat" id="chat"></main>
    <footer class="dock" id="dock"></footer>`;
  const chat = root.querySelector("#chat");
  const dock = root.querySelector("#dock");
  const bar = root.querySelector(".bar");
  const setBar = () => { bar.style.width = `${turnsTotal ? (ctx.turnsDone / turnsTotal) * 100 : 100}%`; };
  setBar();
  new ResizeObserver(() => { chat.scrollTop = chat.scrollHeight; }).observe(dock);
  chat.addEventListener("click", () => skip?.());
  root.querySelector("#speed").addEventListener("click", (e) => { fast = !fast; e.currentTarget.setAttribute("aria-pressed", fast); skip?.(); });
  root.querySelector("#cheat").addEventListener("click", () => openCheatSheet(L));
  root.querySelector("#slow").addEventListener("click", () => setSlow(!slowMode));

  let prev = null;
  for (const it of L.chat) {
    if (token !== session) return;
    if (it.type === "turn") {
      await wait(450);
      if (token !== session) return;
      await (it.kind === "build" ? buildTurn(chat, dock, it, ctx) : chooseTurn(chat, dock, it, ctx));
      ctx.turnsDone++;
      setBar();
      await wait(300);
      prev = it;
      continue;
    }
    if (it.type === "message") {
      // A beat to "read" the chat, then typing / recording / taking a photo. A tap on the chat skips the beat
      // and shortens the indicator to a flash.
      const skipped = await wait(jitter(beat(it, prev)));
      if (token !== session) return;
      const act = activity(it);
      const typing = typingIndicator(chat, it, act);
      await wait(skipped ? 200 : jitter(act.ms));
      typing.remove();
      if (token !== session) return;
      ctx.lastMsg = it;
    } else {
      await wait(it.type === "intro" ? 100 : 600);
    }
    renderItem(chat, it);
    prev = it;
  }
  if (token !== session) return;
  finish(root, chat, dock, L, entry, ctx);
}

// What someone from the story says about your mistakes: green for none, amber for a few (1–3), red for more.
// Only people you've already met; Emre always counts. en = the translation shown under the quote.
const MISTAKE_QUOTES = {
  ok: [
    { who: "Mevrouw Bakker", nl: "Keurig. Geen enkele fout.", en: "Neat. Not a single mistake." },
    { who: "Sanne", nl: "Wauw! Ben je stiekem Nederlands?", en: "Wow! Are you secretly Dutch?" },
    { who: "Emre", nl: "Foutloos! Dat vertel ik morgen aan iedereen op kantoor.", en: "Flawless! I'm telling everyone at the office tomorrow." },
    { who: "Priya", nl: "Oké, nu ben ik een beetje jaloers.", en: "Okay, now I'm a little jealous." },
    { who: "Joost", nl: "Geen fouten? Dat is mij nog nooit gelukt.", en: "No mistakes? I've never managed that." },
  ],
  soft: [
    { who: "Sanne", nl: "Bijna perfect. Bijna, hoor!", en: "Almost perfect. Almost!" },
    { who: "Emre", nl: "Een foutje maakt iedereen. Zelfs Ingrid.", en: "Everyone makes a little mistake. Even Ingrid." },
    { who: "Priya", nl: "Prima! Van fouten leer je het meest.", en: "Fine! You learn the most from mistakes." },
    { who: "Mevrouw Bakker", nl: "Niet slecht. Mijn rode pen blijft vandaag in de la.", en: "Not bad. My red pen stays in the drawer today." },
    { who: "Joost", nl: "Een paar foutjes? Dat noem ik een goede dag.", en: "A few little mistakes? I call that a good day." },
  ],
  bad: [
    { who: "Joost", nl: "Welkom in de club! 😅", en: "Welcome to the club!" },
    { who: "Mevrouw Bakker", nl: "Zo. Even mijn rode pen pakken.", en: "Well. Let me just get my red pen." },
    { who: "Sanne", nl: "Nou ja… morgen weer een dag, hè?", en: "Oh well… tomorrow's another day, right?" },
    { who: "Emre", nl: "Geeft niks. Nog een keer, en dan gaat het vanzelf.", en: "No worries. Once more and it'll come naturally." },
    { who: "Priya", nl: "Ik had er gisteren tien. Je bent in goed gezelschap.", en: "I had ten yesterday. You're in good company." },
  ],
};

function mistakesCard(n) {
  const tone = n === 0 ? "ok" : n <= 3 ? "soft" : "bad";
  const met = metCast();
  const pool = MISTAKE_QUOTES[tone].filter((q) => met.has(q.who));
  const q = pool[Math.floor(Math.random() * pool.length)];
  return `<div class="card mistakes tone-${tone}">
      <div class="mistakes-count"><strong>${n}</strong><span>${n === 1 ? "fout" : "fouten"}</span></div>
      <figure class="mistakes-quote">${avatar(q.who, "quote-avatar")}
        <div><blockquote>„${esc(q.nl)}”</blockquote>
          <figcaption><strong>${who(q.who)}</strong> · <span lang="en">${esc(q.en)}</span></figcaption></div>
      </figure>
    </div>`;
}

function finish(root, chat, dock, L, entry, ctx) {
  markDone(L.id, ctx.mistakes);
  recordDay();
  reminders.reschedule(); // today is done: no reminder tonight
  const idx = course.lessons.findIndex((l) => l.id === L.id);
  const next = course.lessons[idx + 1];
  const end = document.createElement("section");
  end.className = "finish";
  end.innerHTML = `
    ${mistakesCard(ctx.mistakes)}
    <div class="card can-do">
      <h3>${icon("listChecks")} Je kunt nu:</h3>
      <ul>${(L.summary?.canDo || []).map((c) => `<li>${inline(fill(c))}</li>`).join("")}</ul>
    </div>
    ${L.weetje ? `<details class="card weetje"><summary>${icon("bulb")}<span>Weetje: ${inline(L.weetje.title)}</span>${icon("chevronDown", "chev")}</summary>
      <div class="weetje-body">${block(fill(L.weetje.markdown))}</div></details>` : ""}`;
  chat.append(end);
  end.scrollIntoView({ block: "start", behavior: "smooth" });
  sfx.hooray();
  dock.innerHTML = `<div class="row">
      <a class="btn ghost" href="#/path">${icon("arrowLeft")} Pad</a>
      ${next && isUnlocked(next) ? `<a class="btn primary" href="#/lesson/${next.id}">Volgende les ${icon("arrowRight")}</a>` : ""}
    </div>`;
}

function openCheatSheet(L) {
  const sections = [L.cheatSheet, L.soundBonus].filter((s) => s && s.markdown);
  openSheet(`
    <div class="sheet-backdrop"></div>
    <div class="sheet tall" role="dialog" aria-modal="true" aria-label="Spiekbriefje">
      <div class="sheet-head"><h3>${icon("book", "head-ic")} ${esc(L.cheatSheet?.title || "Spiekbriefje")}</h3><button class="icon-btn" id="close" aria-label="Close">${icon("x")}</button></div>
      <div class="md">${sections.length ? sections.map((s, i) => `${i ? `<h4>${esc(s.title)}</h4>` : ""}${block(fill(s.markdown))}`).join("")
        : `<p class="muted">Review lesson — it reuses what the unit already taught.</p>`}</div>
    </div>`);
}
