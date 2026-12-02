// The clothing picker bar, plus the nicer toolbar icons.
import { GARMENTS, PIECES, garment, useGarment } from "./garment.js";
import { store, onChange, commit } from "./state.js";
import { CONFIG } from "./config.js";

const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

const ICONS = {
  tshirt: "M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3c-1 3-7 3-8 0Z",
  fullsleeve: "M8 4 5 6 2 19l3 1 2-8v8h10v-8l2 8 3-1-3-13-3-2c-1 3-7 3-8 0Z",
  sweatshirt: "M8 4 5 6 2 18l3 1 2-7v8h10v-8l2 7 3-1-3-12-3-2c-1 3-7 3-8 0ZM7 17h10",
  hoodie: "M8 7 5 8 2 19l3 1 2-7v8h10v-8l2 7 3-1-3-11-3-1c1-6-9-6-8 0 2 4 6 4 8 0M9 17l1-3h4l1 3",
  tank: "M8 3v4c0 3-1 4-2 5v9h12v-9c-1-1-2-2-2-5V3h-2c0 5-4 5-4 0Z",
  pants: "M7 3h10l2 18h-5l-2-12-2 12H5ZM7 6h10",
  shorts: "M6 6h12l2 12h-6l-2-6-2 6H4ZM6 9h12",
};

const bar = document.createElement("nav");
bar.id = "garments";
bar.setAttribute("aria-label", "Clothing type");
for (const g of GARMENTS) {
  const button = document.createElement("button");
  button.dataset.garment = g.id;
  button.innerHTML = `${svg(ICONS[g.id])}<span>${g.name}</span>`;
  button.onclick = () => choose(g.id);
  bar.append(button);
}
document.querySelector("main").before(bar);

function choose(id) {
  if (id === garment.id) return;
  useGarment(id);
  // artwork on a piece this garment doesn't have moves to its main piece
  const main = PIECES.find(p => p.id === "front") ?? PIECES[0];
  for (const layer of store.design.layers) {
    const same = PIECES.find(p => p.id === layer.piece);
    const p = same ?? main;
    layer.piece = p.id;
    layer.x = same ? Math.min(layer.x, p.w) : p.w / 2;
    layer.y = same ? Math.min(layer.y, p.h) : p.artY;
    if (!same && layer.w > p.w * 0.7) { layer.h *= p.w * 0.7 / layer.w; layer.w = p.w * 0.7; }
  }
  store.design.garment = id;
  commit();
}

// ---------- fabric options: denim colours and wash, trouser fit ----------
const material = document.getElementById("material");
material.closest("label").insertAdjacentHTML("afterend", `
  <div id="denimOptions">
    <label>Denim wash<select id="wash"></select></label>
    <p>Denim colours</p><div id="denimSwatches" class="swatchrow"></div>
  </div>
  <label id="fitRow">Fit<select id="fit-style"></select></label>`);
const wash = document.getElementById("wash"), fit = document.getElementById("fit-style");
Object.keys(CONFIG.washes).forEach(name => wash.add(new Option(name)));
["Slim", "Straight", "Wide"].forEach(name => fit.add(new Option(name)));
wash.onchange = () => { store.design.wash = wash.value; commit(); };
fit.onchange = () => { store.design.fit = fit.value; commit(); };
for (const [name, color] of Object.entries(CONFIG.denimColors)) {
  const button = Object.assign(document.createElement("button"), { title: name });
  button.style.background = button.dataset.color = color;
  button.onclick = () => { store.design.color = color; commit(); };
  document.getElementById("denimSwatches").append(button);
}
// picking denim starts from indigo (runs before the change is saved)
material.addEventListener("change", () => {
  if (material.value === "Denim" && !Object.values(CONFIG.denimColors).includes(store.design.color))
    store.design.color = CONFIG.denimColors.Indigo;
}, true);

let shown = null;
function refresh() {
  bar.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.garment === garment.id));
  const select = document.getElementById("piece");
  const layer = store.design.layers.find(l => l.id === store.selected);
  if (shown !== garment.id) {
    shown = garment.id;
    select.replaceChildren(...PIECES.map(p => new Option(p.name, p.id)));
    document.querySelector(".title span").textContent = garment.name.toUpperCase();
    document.querySelector(".title small").textContent = garment.note;
    document.querySelector("#patternPane .bar small").textContent = `${PIECES.length} pieces`;
    requestAnimationFrame(() => document.getElementById("fit").click());
  }
  if (layer) select.value = layer.piece;
  const design = store.design, legs = PIECES[0].shape.kind === "leg";
  document.getElementById("denimOptions").hidden = design.material !== "Denim";
  document.getElementById("fitRow").hidden = !legs;
  wash.value = design.wash ?? "Mid";
  fit.value = design.fit ?? "Straight";
  document.querySelectorAll("#denimSwatches button").forEach(b => b.classList.toggle("on", b.dataset.color === design.color));
}
onChange(refresh);
refresh();

const buttonIcon = (selector, path) => document.querySelector(selector).innerHTML = svg(path);
buttonIcon('[data-tool="select"]', "M5 3l14 7-6 2-3 7Z");
buttonIcon('[data-tool="pan"]', "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3");
buttonIcon("#toolImage", "M4 5h16v14H4ZM4 16l5-5 4 4 3-3 4 4M15 9h.01");
buttonIcon("#toolText", "M5 7V5h14v2M12 5v14M9 19h6");
buttonIcon("#toolShape", "M5 5h14v14H5Z");
