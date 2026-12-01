// Shows emoji in lesson content as Twemoji artwork, so they look the same on every phone instead of depending on
// the device's emoji font. Images come from the emoji-datasource-twitter package on jsDelivr. Twemoji graphics by
// Twitter, Inc. and other contributors, licensed under CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
//
// Every text node added to the page is scanned, so nothing else has to remember to call this. The interface
// itself uses SVG icons (icons.js), so in practice only lesson content has emoji left to swap. Each image keeps
// the emoji as its alt text: copy, search and screen readers still see the character, and if an image can't load
// (offline, or a sequence the set doesn't have) the native emoji comes back.

const CDN = "https://cdn.jsdelivr.net/npm/emoji-datasource-twitter@15.1.2/img/twitter/64/";

// Flags, keycaps, then pictographs: emoji-style by default, or text-style ones made emoji by U+FE0F, with skin
// tones and ZWJ joins (👩‍💻, 🕵️‍♀️). Plain ☀ or ♀ without U+FE0F are text symbols and stay as they are, except
// ⚠ and ✔, which the lessons use bare as emoji (Weetje and KNM notes).
const BARE = "\\u26A0\\u2714";
const PART = `(?:\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F|[${BARE}])\\p{Emoji_Modifier}?`;
const SOURCE = `\\p{Regional_Indicator}{2}|[#*0-9]\\uFE0F?\\u20E3|${PART}(?:\\u200D(?:${PART}|\\p{Extended_Pictographic}))*`;
const RE = new RegExp(SOURCE, "gu");
const HAS = new RegExp(SOURCE, "u");

const SKIP = "script, style, textarea, input, select, option, [data-native-emoji]";

// emoji-datasource names files by code point, lower-case hex padded to 4 digits, joined by "-". A bare ⚠ or ✔
// is filed under its emoji form, with U+FE0F.
function fileName(seq) {
  if (new RegExp(`^[${BARE}]$`, "u").test(seq)) seq += "️";
  return [...seq].map((c) => c.codePointAt(0).toString(16).padStart(4, "0")).join("-");
}

function replaceText(node) {
  const text = node.nodeValue;
  if (!HAS.test(text) || node.parentElement?.closest(SKIP)) return;
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const m of text.matchAll(RE)) {
    if (m.index > pos) frag.append(text.slice(pos, m.index));
    const img = document.createElement("img");
    img.className = "emoji";
    img.alt = m[0];
    img.draggable = false;
    img.decoding = "async";
    img.src = `${CDN}${fileName(m[0])}.png`;
    frag.append(img);
    pos = m.index + m[0].length;
  }
  if (pos < text.length) frag.append(text.slice(pos));
  node.replaceWith(frag);
}

export function emojify(root) {
  if (root.nodeType === Node.TEXT_NODE) return replaceText(root);
  if (root.nodeType !== Node.ELEMENT_NODE || root.closest(SKIP)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (HAS.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
  nodes.forEach(replaceText);
}

// A message that is only one to three emoji shows them big, as chat apps do.
export function isJumbo(text) {
  const t = String(text ?? "").trim();
  if (!t || t.replace(RE, "").trim()) return false;
  return (t.match(RE) || []).length <= 3;
}

// Missing image: try once without U+FE0F (some files are named without it), then fall back to the native emoji.
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!img.matches?.("img.emoji")) return;
  if (!img.dataset.retried && img.src.includes("-fe0f")) {
    img.dataset.retried = "1";
    img.src = img.src.replace(/-fe0f/g, "");
    return;
  }
  // Marked, so the observer below doesn't turn it straight back into an image.
  const native = document.createElement("span");
  native.dataset.nativeEmoji = "";
  native.textContent = img.alt;
  img.replaceWith(native);
}, true);

new MutationObserver((records) => {
  for (const r of records) for (const n of r.addedNodes) emojify(n);
}).observe(document.body, { childList: true, subtree: true });
