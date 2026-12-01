// A teeny tiny buzz whenever you tap something tappable: buttons, links, the lessons on the path, names and pictures
// in the chat. Uses the browser's Vibration API, which the Android app's WebView passes on to the phone's motor (the
// app has the VIBRATE permission for it; no prompt). Desktop browsers and iPhones just ignore it. Can be switched
// off in Instellingen › Trillen.

import { state } from "./state.js";

const BUZZ_MS = 10; // short enough to feel like a tick, not a buzz
const TAPPABLE = "button:not(:disabled), a[href], summary, label, input:not(:disabled), select, .step, .tap, [data-person], [role=button]";

export function buzz(ms = BUZZ_MS) {
  if (state.haptics === false || !navigator.vibrate) return;
  if (navigator.userActivation && !navigator.userActivation.isActive) return; // not a real tap: the browser would refuse
  try {
    navigator.vibrate(ms);
  } catch {
    // Blocked (no user gesture yet, or not allowed in this frame): no buzz, nothing else changes.
  }
}

// Capture phase, so it still buzzes when a handler further down stops the click from bubbling.
document.addEventListener("click", (e) => {
  if (e.target.closest?.(TAPPABLE)) buzz();
}, true);
