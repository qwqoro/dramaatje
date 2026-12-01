// Short interface sounds, synthesised with the Web Audio API so no sound files are needed.
//   received() a character's message pops up
//   sent()     the player's message goes out (a correct answer)
//   wrong()    an incorrect answer
//   soft()     good Dutch, but not what you mean here (≈)
//   hooray()   lesson complete: "ta-da!" plus a burst of applause
// Turned off with state.sound === false (Settings → Geluidseffecten).

import { state } from "./state.js";

let ctx = null;
let lastReceived = 0;

function audio() {
  if (state.sound === false) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx ??= new AC();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
  } catch {
    return null;
  }
  return ctx;
}

// Browsers only allow sound after the user has tapped something: unlock the audio context on the first tap.
document.addEventListener("pointerdown", () => { if (state.sound !== false) audio(); }, { capture: true });

function out(ac, volume = 0.8) {
  const g = ac.createGain();
  g.gain.value = volume;
  g.connect(ac.destination);
  return g;
}

// One tone. freq is in Hz, or [from, to] for a quick glide; at, len and hold (time at full volume before it
// fades) are in seconds.
function tone(ac, dest, { freq, at = 0, len = 0.15, gain = 0.2, type = "sine", hold = 0 }) {
  const t = ac.currentTime + at;
  const [f0, f1] = Array.isArray(freq) ? freq : [freq, freq];
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + len * 0.6);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  if (hold) g.gain.setValueAtTime(gain, t + 0.008 + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(g).connect(dest);
  osc.start(t);
  osc.stop(t + len + 0.03);
}

// A short band-passed noise sweep: the "whoosh" of a message leaving.
function whoosh(ac, dest, { at = 0, len = 0.14, gain = 0.06, from = 900, to = 4000 }) {
  const t = ac.currentTime + at;
  const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * len), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(from, t);
  bp.frequency.exponentialRampToValueAtTime(to, t + len);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + len * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(bp).connect(g).connect(dest);
  src.start(t);
  src.stop(t + len + 0.03);
}

// Applause: dozens of tiny noise bursts ("claps") scattered over len seconds, densest at the start.
function applause(ac, dest, { at = 0, len = 1.6, claps = 70, gain = 0.3 }) {
  const sr = ac.sampleRate;
  const n = Math.ceil(sr * len);
  const buf = ac.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  for (let c = 0; c < claps; c++) {
    const size = Math.floor(sr * (0.01 + Math.random() * 0.02));
    const start = Math.floor(Math.pow(Math.random(), 1.7) * (n - size));
    const amp = 0.35 + Math.random() * 0.65;
    for (let i = 0; i < size; i++) d[start + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (size / 4));
  }
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1700;
  bp.Q.value = 0.6;
  const t = ac.currentTime + at;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.08);
  g.gain.setValueAtTime(gain, t + len * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(bp).connect(g).connect(dest);
  src.start(t);
}

// "Hoera!": a quick rising C-E-G-C, a bright held C major chord, sparkles on top, and applause underneath.
export function hooray() {
  const ac = audio();
  if (!ac) return;
  const dest = out(ac, 0.9);
  const run = [523.25, 659.25, 783.99, 1046.5];
  run.forEach((f, i) => tone(ac, dest, { freq: f, at: i * 0.085, len: 0.2, gain: 0.13, type: "triangle" }));
  for (const f of [523.25, 659.25, 783.99, 1046.5]) {
    tone(ac, dest, { freq: f, at: 0.36, len: 1.1, hold: 0.25, gain: 0.06, type: "triangle" });
  }
  tone(ac, dest, { freq: 1318.5, at: 0.36, len: 1.0, hold: 0.2, gain: 0.05 });
  [0.46, 0.55, 0.63, 0.74, 0.84, 0.97, 1.1].forEach((t, i) => {
    tone(ac, dest, { freq: 2093 + (i % 3) * 330 + Math.random() * 150, at: t, len: 0.14, gain: 0.035 });
  });
  applause(ac, dest, { at: 0.3 });
}

// A soft two-step "blip-ding". Throttled, so fast mode doesn't turn it into a machine gun.
export function received() {
  const ac = audio();
  if (!ac) return;
  const now = performance.now();
  if (now - lastReceived < 150) return;
  lastReceived = now;
  const dest = out(ac);
  tone(ac, dest, { freq: [520, 880], len: 0.09, gain: 0.22 });
  tone(ac, dest, { freq: 1175, at: 0.075, len: 0.17, gain: 0.11 });
}

// Whoosh plus a bright rising fifth.
export function sent() {
  const ac = audio();
  if (!ac) return;
  const dest = out(ac);
  whoosh(ac, dest, {});
  tone(ac, dest, { freq: 784, at: 0.06, len: 0.12, gain: 0.15, type: "triangle" });
  tone(ac, dest, { freq: 1175, at: 0.13, len: 0.24, gain: 0.15, type: "triangle" });
}

// Two low falling notes.
export function wrong() {
  const ac = audio();
  if (!ac) return;
  const dest = out(ac);
  tone(ac, dest, { freq: [370, 349], len: 0.14, gain: 0.22, type: "triangle" });
  tone(ac, dest, { freq: [277, 247], at: 0.13, len: 0.26, gain: 0.22, type: "triangle" });
}

// Gentler than wrong(): two mid notes, a small step down, like a doubtful "hmm".
export function soft() {
  const ac = audio();
  if (!ac) return;
  const dest = out(ac);
  tone(ac, dest, { freq: 587, len: 0.12, gain: 0.15, type: "triangle" });
  tone(ac, dest, { freq: 523, at: 0.12, len: 0.22, gain: 0.15, type: "triangle" });
}
