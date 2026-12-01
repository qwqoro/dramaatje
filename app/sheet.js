// Bottom sheets: a lesson's details, the reeks, the spiekbriefje. One at a time, in #sheet-root. Opening one slides
// it up from the bottom while the page behind darkens; closing slides it back down and fades the dark away, then
// removes it. The motion itself is CSS (#sheet-root.open in style.css); this only flips the class at the right time.

const root = document.getElementById("sheet-root");
const OUT_MS = 240; // the closing transition in style.css, plus a little
let clearing = 0;

// html: a .sheet-backdrop and a .sheet. A tap on the backdrop or on #close closes it.
export function openSheet(html) {
  clearTimeout(clearing);
  root.classList.remove("open");
  root.innerHTML = html;
  root.getBoundingClientRect(); // lay it out below the screen first, so it slides in
  root.classList.add("open");
  root.querySelector(".sheet-backdrop")?.addEventListener("click", closeSheet);
  root.querySelector("#close")?.addEventListener("click", closeSheet);
  return root;
}

export function closeSheet() {
  if (!root.classList.contains("open")) return;
  root.classList.remove("open");
  clearTimeout(clearing);
  clearing = setTimeout(() => { root.innerHTML = ""; }, OUT_MS);
}
