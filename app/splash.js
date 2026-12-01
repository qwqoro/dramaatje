// The splash screen: the app's orange with the white chat bubble and the name. It's in index.html, so it's there from
// the very first frame, and main.js hides it as soon as the first screen is drawn: a quick fade with the bubble
// growing a touch, never shorter than MIN_MS so it doesn't just flicker. The Android launch screen is the same
// orange and bubble (android/app/src/main/res), so opening the app goes native splash → this → app without a jump.

const MIN_MS = 500; // from the moment the page started loading
const FADE_MS = 300; // keep in step with #splash in style.css

const el = document.getElementById("splash");
let fading;
// Resolves when the splash starts to fade: the path's opening animation starts then, under the fade.
export const splashGone = new Promise((resolve) => { fading = resolve; });

export function hideSplash() {
  if (!el || el.classList.contains("out")) return fading();
  setTimeout(() => {
    el.classList.add("out");
    fading();
    setTimeout(() => el.remove(), FADE_MS + 50);
  }, Math.max(0, MIN_MS - performance.now()));
}
