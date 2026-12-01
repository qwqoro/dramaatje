// Little Dutch scenes for the empty pocket at the end of each unit, between it and the next one: one per gap, all
// different, each tied to the units on either side and to Dutch life. They're AI-generated pictures in img/deco/,
// transparent 4:3 images that all stand on the same baseline. main.js places and sizes them.

// In road order: gap n sits between unit n and unit n+1, counting units straight through the three parts.
export const DECOS = [
  "01-grachtenpanden.png", "02-kaas.png", "03-brug.png", "04-fiets-weg.png", "05-koningsdag.png", "06-thee.png",
  "07-bakfiets.png", "08-trein.png", "09-sinterklaas.png", "10-portiekflat.png", "11-hagelslag.png",
  "12-geslaagd.png", "13-stembus.png", "14-voordeur.png", "15-zolder.png", "16-borrel.png", "17-volkstuin.png",
  "18-haringkar.png", "19-ooievaar.png", "20-muisjes.png", "21-woonboot.png", "22-vuurtoren.png", "23-trekker.png",
  "24-molen.png", "25-automatiek.png", "26-delftsblauw.png", "27-stadhuis.png", "28-stroopwafel.png",
  "29-klompen.png",
];

// The very end of the road: a Dutch passport beside the last stop (3.51), after the last unit.
export const FINALE = "30-paspoort.svg";

export const RATIO = 4 / 3; // width / height of every scene

export const decoHtml = (file) =>
  `<div class="deco" aria-hidden="true"><img src="../img/deco/${file}" alt="" loading="lazy" decoding="async"></div>`;
