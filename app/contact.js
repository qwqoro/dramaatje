// The contact card: tap a character's name or picture in a lesson and their card slides in over the chat, like the
// contact info page of a messaging app. It shows a big picture (or their initials on their colour), a green "online"
// dot, their name, and the player's own note on who they are (the notes are in contact-notes.js).
//
// The lesson underneath stays exactly as it was: nothing is re-rendered, and the chat's pacing waits while the card
// is open (lesson.js waits for whenClosed()), so no message slips in unseen. Opening the card adds a history entry,
// so the Android back button (or the browser's) closes the card instead of leaving the lesson.

import { esc } from "./md.js";
import { fill } from "./state.js";
import { icon } from "./icons.js";
import { hue, initials } from "./people.js";
import { contactFor } from "./contact-notes.js";

let layer = null;   // the open card
let opener = null;  // what was tapped, to give focus back on close
let release = null;
let closed = Promise.resolve();

// Resolves once no card is open (straight away if none is).
export const whenClosed = () => closed;

// The attribute that makes a name or picture open someone's card; empty for senders who don't have one.
export const personAttr = (sender) => (contactFor(sender) ? ` data-person="${esc(sender)}"` : "");

export function openContact(sender, from) {
  const c = contactFor(sender);
  if (!c || layer) return;
  document.querySelector(".gloss")?.remove();
  opener = from || document.activeElement;
  closed = new Promise((resolve) => { release = resolve; });

  layer = document.createElement("div");
  layer.className = "contact-layer";
  layer.innerHTML = `
    <div class="contact-backdrop"></div>
    <section class="contact" role="dialog" aria-modal="true" aria-labelledby="contact-name">
      <header class="topbar contact-top">
        <button class="icon-btn" id="contact-back" aria-label="Terug">${icon("arrowLeft")}</button>
        <h2>Contactinfo</h2>
      </header>
      <div class="contact-body">
        <div class="contact-pic">
          <div class="contact-photo" style="--h:${hue(c.slug)}"><span>${esc(c.initials || initials(c.name))}</span>
            <img src="../img/contacts/${c.slug}.jpg" alt=""></div>
          <span class="online" role="img" aria-label="online" title="online"></span>
        </div>
        <h3 id="contact-name">${esc(fill(c.name))}</h3>
        <div class="contact-note">
          <div class="contact-note-label">${icon("pencil")} Notitie</div>
          <p>${esc(fill(c.note))}</p>
        </div>
      </div>
    </section>`;
  // The big photo comes from img/contacts/. Without one,
  // fall back to the small chat avatar, and without that, the initials underneath show.
  const img = layer.querySelector(".contact-photo img");
  img.addEventListener("error", () => {
    if (img.src.includes("/img/contacts/")) img.src = `../img/avatars/${c.slug}.jpg`;
    else img.remove();
  });
  layer.querySelector(".contact-backdrop").addEventListener("click", requestClose);
  layer.querySelector("#contact-back").addEventListener("click", requestClose);

  document.body.append(layer);
  document.getElementById("app")?.setAttribute("inert", "");
  layer.getBoundingClientRect(); // lay it out off-screen first, so it slides in
  layer.classList.add("open");
  layer.querySelector("#contact-back").focus({ preventScroll: true });
  history.pushState({ contact: true }, "");
}

// The back arrow, the dimmed edge and Escape go through history, so the entry the card added is used up.
function requestClose() {
  if (history.state?.contact) history.back(); // the popstate below closes the card
  else hide();
}

function hide() {
  if (!layer) return;
  const el = layer;
  layer = null;
  el.classList.remove("open");
  let gone = false;
  const remove = () => { if (!gone) { gone = true; el.remove(); } };
  el.querySelector(".contact").addEventListener("transitionend", remove, { once: true });
  setTimeout(remove, 450); // no transition (reduced motion): remove it anyway
  document.getElementById("app")?.removeAttribute("inert");
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  opener = null;
  release?.();
  release = null;
  closed = Promise.resolve();
}

window.addEventListener("popstate", hide);
window.addEventListener("hashchange", hide); // leaving the lesson some other way
document.addEventListener("keydown", (e) => { if (layer && e.key === "Escape") requestClose(); });

// One listener for every name and picture, wherever it's drawn. Capture phase, so the tap doesn't also
// fast-forward the chat.
document.addEventListener("click", (e) => {
  const el = e.target.closest?.("[data-person]");
  if (!el || el.closest(".contact-layer")) return;
  e.stopPropagation();
  openContact(el.dataset.person, el);
}, true);
