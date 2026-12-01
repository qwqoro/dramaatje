// Who's who: the contact card that slides in when you tap a character's name or picture in a lesson (contact.js).
// Each note is what the player typed the day they saved the number, and never touched again: only what they knew
// at that moment (usually the very start of the person's first lesson), so a note can't give the story away, even
// when the card is opened before that lesson's twist. No romance for the player, no nationality.
//
// Keyed by the picture slug from people.js (avatarSlug), so "~Sanne", "Sanne 🏠" and "Sanne (Dagje DH 🌧️)" all find
// "sanne". ALIASES sends other labels for the same person to their entry. Senders that aren't people you'd keep in
// your phone (a form, a website, the doorbell, the fridge notes, automated texts, recorded announcements) have no
// entry, so their names stay plain text. `name` is the name on the card; `initials` (optional) replaces the ones
// people.js would take from it, where a title or "De" gets in the way.

import { avatarSlug } from "./people.js";

export const CONTACTS = {
  // ---------- home: Merelstraat 12 ----------
  sanne: { name: "Sanne", note: "New flatmate 🏠 From Zwolle, seems super nice! Met her in Mark's house group." },
  mark: { name: "Mark", note: "Landlord, Merelstraat 12A. Key under the mat 🔑" },
  "mevrouw-bakker": { name: "Mevrouw Bakker", note: "Neighbour from downstairs. Heard \"a lot of noise\" upstairs last night 😬 Signs every text \"Gr. R. Bakker\". Say u!" },
  "kees-visser": { name: "Kees Visser", note: "Owner of the building. Just landed from Spain, on his way over in a taxi 😬" },
  joost: { name: "Joost", note: "Sanne's brother. Rang at 2 a.m.: no key, phone dead, wallet \"somewhere\". Sleeping on the couch, \"alleen vannacht\"." },
  femke: { name: "Femke", note: "Daan's sister, maybe my new flatmate (Priya's idea). Climate activist, \"maar heel lief\" 🌱" },

  // ---------- work: Trapkracht ----------
  emre: { name: "Emre", note: "New colleague at Trapkracht 💼 Sent me pronunciation drills before I'd even landed ✈️" },
  ingrid: { name: "Ingrid", note: "Team lead at Trapkracht. \"Zeg maar Ingrid.\" Everyone's je here, even her." },
  lotte: { name: "Lotte", note: "Colleague at Trapkracht. The oat milk in the fridge is hers 🥛" },
  bram: { name: "Bram", note: "Colleague from Team Trapkracht 💼" },
  stagiair: { name: "Noa", note: "The intern. Eats out every day: \"the microwave here is scary\"." },
  "de-schoonmaker": { name: "Meneer Hassan", note: "Cleans the office, after 17:00 🧹" },
  vertrouwenspersoon: { name: "Karin", note: "The vertrouwenspersoon at Trapkracht." },
  marloes: { name: "Marloes", note: "HR. Wants my diplomas \"ter verificatie\" 📄" },
  lieke: { name: "Lieke", note: "Recruiter at FietsFlow. Emailed me out of nowhere 👀" },

  // ---------- Emre's family ----------
  fatma: { name: "Fatma", note: "Emre's wife. The calm one in that house." },
  elif: { name: "Elif", note: "Emre's daughter, groep 8. Very polite, very serious 📚" },
  mert: { name: "Mert", note: "Emre's son, 6, groep 3. Draws butterflies on everything 🦋" },
  hasan: { name: "Hasan", note: "Emre's opa. Has lived here for sixty years!" },
  ayse: { name: "Ayşe", note: "Fatma's mum, over from Izmir. Brings food. A lot of food 🍲" },
  marieke: { name: "Marieke", note: "The kraamverzorgster at Emre and Fatma's." },

  // ---------- school ----------
  "juf-esther": { name: "Juf Esther", note: "Mert's teacher, groep 3. Every message starts with \"Beste ouders,\"" },
  monique: { name: "Monique", note: "Groep 3 parents' app. Types in CAPS LOCK." },
  rachid: { name: "Rachid", note: "Groep 3 parents' app. The calm one." },
  nadia: { name: "Nadia", note: "Groep 3 parents' app. Lévi and Senna's mum." },
  "secretariaat-obs-de-lindeboom": { name: "OBS De Lindeboom", initials: "DL", note: "Mert's school office. Ill? Call before 8:30 🤒" },
  juf: { name: "Juf (groep 8)", note: "Elif's teacher in groep 8." },
  "mevrouw-jansen": { name: "Mevrouw Jansen", note: "Elif's mentor at school." },
  "meneer-de-wit": { name: "Meneer De Wit", initials: "DW", note: "Elif's maths teacher. Yes, the one from the meme 😬" },

  // ---------- Priya and the Hoekstras ----------
  priya: { name: "Priya", note: "Met her at the library taalcafé ☕ Lives in Amstelveen, works in software in Amsterdam. Mondays and Thursdays." },
  daan: { name: "Daan", note: "Priya's boyfriend 💑" },
  "ans-hoekstra": { name: "Ans Hoekstra", note: "Daan's mum. Throws a serious kringverjaardag 🎂" },
  "sietse-hoekstra": { name: "Sietse Hoekstra", note: "Daan's dad. Dairy farmer, has a tractor 🚜" },
  "pake-hoekstra": { name: "Pake Hoekstra", note: "Daan's grandpa. Everyone calls him Pake (Frisian for opa). Voice notes in very Frisian Dutch 🐔" },

  // ---------- Wim and the allotment ----------
  wim: { name: "Wim", note: "My taalmaatje via the Taalhuis 🌱 Retired history teacher, now a volunteer. \"Zeg maar je.\"" },
  gerrit: { name: "Gerrit", note: "Wim's allotment neighbour. The other side of the hedge ✂️" },
  els: { name: "Els", note: "Plot-holder at De Pompoen. Wants everyone to stay calm 🌻" },
  "de-voorzitter": { name: "Meijer", note: "Chair of the allotment association." },
  erik: { name: "Erik", note: "Mevrouw Bakker's son. Never met him. Has \"questions\"." },
  "notaris-dekker": { name: "Notaris Dekker", note: "The notaris. Long wooden table, very calm voice." },

  // ---------- around town ----------
  thomas: { name: "Thomas", note: "Knows Sanne from way back 👀 His vrijmarkt stall was full of her old stuff." },
  "r-de-groot": { name: "R. de Groot", note: "Clerk at Balie 4, gemeente Amstelveen. Very punctual." },
  dennis: { name: "Dennis", note: "Marktplaats buyer. Came for the blue bike 🚲" },
  "shop-medewerker": { name: "Shop medewerker", note: "Phone shop in Amstelveen. Made me spell my name for the SIM form 🔤" },
  assistente: { name: "Assistente huisarts", note: "Huisartsenpraktijk De Boer. Asks a lot of questions 📞" },
  "huisarts-de-boer": { name: "Dokter De Boer", initials: "DB", note: "My huisarts 🩺" },
  operator: { name: "Operator (politie)", note: "Police line, 0900-8844. Talks super fast." },
  medewerker: { name: "Medewerker Fietsdepot", note: "Fietsdepot. Bring a photo of the bike 🚲" },
  boa: { name: "Boa (handhaving)", note: "Boa from handhaving. Very calm." },
  kassamedewerker: { name: "Kassamedewerker", note: "Mauritshuis ticket desk 🎟️" },
  verkoopster: { name: "Verkoopster", note: "Home-goods shop. Keep the bonnetje 🧾" },
  "voorzitter-huurcommissie": { name: "Voorzitter Huurcommissie", note: "Chairs the Huurcommissie hearing ⚖️" },
  "mevrouw-scholten": { name: "Mevrouw Scholten", note: "From the gemeente, at the Zoef hearing." },
  dylan: { name: "Dylan", note: "From Zoef, the delivery hub 🛵" },
};

// Other labels for someone who already has a card.
const ALIASES = {
  "meneer-visser": "kees-visser",
  ans: "ans-hoekstra",
  "dokter-de-boer": "huisarts-de-boer",
};

// The card for a sender label, with the slug of their picture, or null if they don't have one.
export function contactFor(sender) {
  const s = avatarSlug(sender);
  const slug = ALIASES[s] || s;
  const c = CONTACTS[slug];
  return c ? { slug, ...c } : null;
}
