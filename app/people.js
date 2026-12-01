// Characters' names, picture file names, initials and colours. Shared by the chat (lesson.js) and the reminders
// (reminders.js).

import { fill } from "./state.js";

// A stable colour per person (the hue of their initials circle and their name in group chats).
export function hue(name) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

// The person behind a display name: "~Sanne", "Sanne 🏠" and "Sanne (Dagje DH 🌧️)" are all Sanne.
export function personName(sender) {
  return fill(sender).replace(/^~/, "").replace(/\([^)]*\)/g, "").replace(/\bMevr\.(?=\s)/, "Mevrouw")
    .replace(/[^\p{L}\p{N}\s.'-]/gu, "").replace(/\s+/g, " ").trim() || fill(sender);
}

// File name for a profile picture: img/avatars/<slug>.jpg, e.g. "mevrouw-bakker", "emre", "kees-visser".
export function avatarSlug(sender) {
  return personName(sender).replace(/ı/g, "i").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Initials from the capitalised words ("R. de Groot" → RG, "juf Esther" → E).
export function initials(sender) {
  const words = personName(sender).split(" ").filter((w) => /\p{L}/u.test(w));
  const caps = words.filter((w) => /^\p{Lu}/u.test(w));
  return (caps.length ? caps : words).slice(0, 2).map((w) => w.match(/\p{L}/u)[0].toUpperCase()).join("");
}
