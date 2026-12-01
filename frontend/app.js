// Connects the buttons and panels to the editor, the 3D preview and the server.
import { CONFIG } from "./config.js";
import { PIECES } from "./garment.js";
import { store, assets, onChange, emit, commit, step, canStep, reset, loadAsset,
         addLayer, selectedLayer, uid } from "./state.js";
import { createEditor } from "./editor.js";
import { createPreview } from "./preview.js";

const $ = id => document.getElementById(id);
const all = s => [...document.querySelectorAll(s)];
const pick = (buttons, active) => buttons.forEach(b => b.classList.toggle("on", b === active));
let projectName = "";

document.documentElement.style.setProperty("--accent", CONFIG.accent);
document.title = $("brand").textContent = CONFIG.name;

const editor = createEditor($("pattern"), $("zoomLabel"));
let preview = null;
try { preview = createPreview($("three")); }
catch (e) { $("three").textContent = "3D preview needs WebGL: " + e.message; }

function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").classList.remove("show"), 2600);
}

function download(url, filename) {
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
}

async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : `Request failed (${response.status})`);
  }
  return response;
}
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const safely = fn => async (...args) => { try { await fn(...args); } catch (e) { toast(e.message); } };

// ---------- text and shapes become images, so every layer behaves the same ----------
async function textImage(text, font, ink) {
  const size = 220;
  await document.fonts.load(`${size}px "${font}"`);
  const c = document.createElement("canvas"), g = c.getContext("2d");
  const lines = (text || " ").split("\n");
  const setFont = () => g.font = `${size}px "${font}"`;
  setFont();
  c.width = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width))) + size * 0.4;
  c.height = Math.ceil(lines.length * size * 1.15 + size * 0.3);
  setFont();
  Object.assign(g, { fillStyle: ink, textAlign: "center", textBaseline: "middle" });
  lines.forEach((l, i) => g.fillText(l, c.width / 2, size * 0.15 + size * 1.15 * (i + 0.5)));
  return c.toDataURL();
}

function squareImage(ink) {
  const c = document.createElement("canvas");
  c.width = c.height = 400;
  const g = c.getContext("2d");
  g.fillStyle = ink; g.beginPath(); g.roundRect(0, 0, 400, 400, 40); g.fill();
  return c.toDataURL();
}

const addText = safely(async () => {
  const props = { type: "text", name: "Your text", text: "MOCK IT\nUP", font: CONFIG.fonts[0], ink: "#ffffff" };
  await addLayer(await textImage(props.text, props.font, props.ink), props);
});

let renderId = 0;
async function redrawLayer(layer) {
  const mine = ++renderId;
  const url = layer.type === "text" ? await textImage(layer.text, layer.font, layer.ink) : squareImage(layer.ink);
  const asset = uid(), img = await loadAsset(asset, url);
  const live = store.design.layers.find(l => l.id === layer.id);
  if (mine !== renderId || !live) return;  // a newer edit replaced this one
  const lineScale = live.h / (live.textHeight ?? img.height);
  live.asset = asset;
  if (live.type === "text") {  // keep the letter size steady while typing
    const previous = live.textHeight;
    if (previous) live.w = img.width * lineScale;
    live.textHeight = img.height;
  }
  live.h = live.w * img.height / img.width;
  commit();
}

$("file").onchange = safely(async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if (file.size > 10e6) throw new Error("Please use an image under 10 MB");
  const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file); });
  await addLayer(url, { type: "image", name: file.name.replace(/\.\w+$/, "") });
});
$("addImage").onclick = $("toolImage").onclick = () => $("file").click();
$("addText").onclick = $("toolText").onclick = addText;
$("toolShape").onclick = safely(() => addLayer(squareImage("#ffffff"), { type: "shape", name: "Square", ink: "#ffffff", w: 10 }));

// ---------- inspector ----------
CONFIG.fonts.forEach(f => $("font").add(new Option(f)));
PIECES.forEach(p => $("piece").add(new Option(p.name, p.id)));
Object.keys(CONFIG.materials).forEach(m => $("material").add(new Option(m)));

function edit(id, apply) {
  $(id).addEventListener("input", () => { const l = selectedLayer(); if (l) { apply(l, $(id).value); emit(); } });
  $(id).addEventListener("change", () => commit());
}
edit("width", (l, v) => { const w = Math.min(150, Math.max(1, +v || 1)); l.h *= w / l.w; l.w = w; });
edit("rotation", (l, v) => l.rot = +v || 0);
edit("piece", (l, v) => { const p = PIECES.find(p => p.id === v); l.piece = v; l.x = p.w / 2; l.y = p.h / 2; });
for (const id of ["text", "font", "ink"]) $(id).addEventListener("input", safely(async () => {
  const l = selectedLayer();
  if (!l) return;
  if (l.type === "text" && !l.textHeight) {
    const img = await loadAsset(l.asset, assets[l.asset]);
    l.textHeight = img.height;
  }
  l[id] = $(id).value;
  if (l.type === "text" && id === "text") l.name = l.text.replace(/\n/g, " ") || "Text";
  await redrawLayer(l);
}));
$("centre").onclick = () => { const l = selectedLayer(); l.x = PIECES.find(p => p.id === l.piece).w / 2; commit(); };
$("duplicate").onclick = () => {
  const copy = { ...selectedLayer(), id: uid() };
  copy.x += 2; copy.y += 2;
  store.design.layers.push(copy); store.selected = copy.id; commit();
};

function remove(id) {
  store.design.layers = store.design.layers.filter(l => l.id !== id);
  if (store.selected === id) store.selected = null;
  commit();
}

function renderLayers() {
  const list = $("layers");
  list.replaceChildren(...[...store.design.layers].reverse().map(layer => {
    const li = document.createElement("li");
    li.classList.toggle("on", layer.id === store.selected);
    const button = (label, title, action) => {
      const b = Object.assign(document.createElement("button"), { textContent: label, title });
      b.onclick = e => { e.stopPropagation(); action(); };
      return b;
    };
    const img = Object.assign(document.createElement("img"), { src: assets[layer.asset] ?? "", alt: "" });
    const name = document.createElement("span");
    name.textContent = layer.name;
    name.append(Object.assign(document.createElement("small"), { textContent: layer.type }));
    li.append(button(layer.visible ? "👁" : "—", "Show / hide", () => { layer.visible = !layer.visible; commit(); }),
      img, name,
      button("↑", "Bring forward", () => move(layer, 1)), button("↓", "Send back", () => move(layer, -1)),
      button("✕", "Delete", () => remove(layer.id)));
    li.onclick = () => { store.selected = layer.id; emit(); };
    return li;
  }));
  if (!store.design.layers.length) list.innerHTML = "<p>No artwork yet.</p>";
}

function move(layer, by) {
  const a = store.design.layers, i = a.indexOf(layer), j = i + by;
  if (j < 0 || j >= a.length) return;
  [a[i], a[j]] = [a[j], a[i]];
  commit();
}

// ---------- fabric ----------
CONFIG.swatches.forEach(color => {
  const b = Object.assign(document.createElement("button"), { title: color });
  b.style.background = b.dataset.color = color;
  b.onclick = () => { store.design.color = color; commit(); };
  $("swatches").append(b);
});
for (const id of ["color", "color2", "collar"]) {
  $(id).oninput = () => { store.design[id] = $(id).value; emit(); };
  $(id).onchange = () => commit();
}
$("gradient").onchange = () => { store.design.gradient = $("gradient").checked; commit(); };
$("material").onchange = () => { store.design.material = $("material").value; commit(); };
$("matchCollar").onclick = () => { store.design.collar = null; commit(); };

function sync() {
  const d = store.design, l = selectedLayer();
  const set = (id, value) => { if (document.activeElement !== $(id)) $(id).value = value; };
  set("color", d.color); set("color2", d.color2); set("collar", d.collar ?? d.color); set("material", d.material);
  $("gradient").checked = d.gradient;
  $("color2Row").hidden = !d.gradient;
  all("#swatches button").forEach(b => b.classList.toggle("on", b.dataset.color === d.color));
  $("inspector").hidden = !l;
  if (l) {
    $("textFields").hidden = l.type !== "text";
    $("inkRow").hidden = l.type === "image";
    if (l.type === "text") { set("text", l.text); set("font", l.font); }
    if (l.ink) set("ink", l.ink);
    set("width", +l.w.toFixed(1)); set("rotation", l.rot); set("piece", l.piece);
  }
  $("undo").disabled = !canStep(-1);
  $("redo").disabled = !canStep(1);
  renderLayers();
}
onChange(sync);

// ---------- layout, tools, scene ----------
all("#layout button").forEach(b => b.onclick = () => { pick(all("#layout button"), b); document.querySelector("main").dataset.layout = b.dataset.v; });
all("[data-tool]").forEach(b => b.onclick = () => { pick(all("[data-tool]"), b); editor.setTool(b.dataset.tool); });
all("[data-unit]").forEach(b => b.onclick = () => { pick(all("[data-unit]"), b); editor.setUnit(b.dataset.unit); });
all("[data-tab]").forEach(b => b.onclick = () => {
  pick(all("[data-tab]"), b);
  $("design").hidden = b.dataset.tab !== "design"; $("scene").hidden = b.dataset.tab !== "scene";
});
all("#views button").forEach(b => b.onclick = () => { pick(all("#views button"), b); preview?.view(b.dataset.v); });
$("zoomIn").onclick = () => editor.zoom(1.2);
$("zoomOut").onclick = () => editor.zoom(1 / 1.2);
$("fit").onclick = editor.fit;
$("resetView").onclick = () => preview?.reset();
$("theme").onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  editor.draw();
};
$("background").value = CONFIG.background;
const paintBackdrop = () => $("backdrop").style.setProperty("--backdrop", $("background").value);
$("background").oninput = paintBackdrop; paintBackdrop();
$("light").oninput = () => preview?.light(+$("light").value);
$("spin").onchange = () => preview?.spin($("spin").checked);
$("hanger").onchange = () => preview?.hanger($("hanger").checked);

// ---------- files ----------
$("undo").onclick = () => step(-1);
$("redo").onclick = () => step(1);
$("new").onclick = () => { if (confirm("Start a new design? Unsaved changes are lost.")) { projectName = ""; reset(); } };

$("save").onclick = safely(async () => {
  const name = prompt("Project name", projectName || "my design")?.trim();
  if (!name) return;
  const exists = (await (await api("/api/projects")).json()).some(n => n.toLowerCase() === name.toLowerCase());
  if (exists && name !== projectName && !confirm(`Replace the saved project "${name}"?`)) return;
  const used = Object.fromEntries(store.design.layers.map(l => [l.asset, assets[l.asset]]));
  await api(`/api/projects/${encodeURIComponent(name)}`, json("PUT", { design: store.design, assets: used }));
  projectName = name;
  toast(`Saved "${name}"`);
});

$("open").onclick = safely(async () => {
  const names = await (await api("/api/projects")).json();
  $("projects").replaceChildren(...names.map(name => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.textContent = name;
    b.onclick = safely(async () => {
      const data = await (await api(`/api/projects/${encodeURIComponent(name)}`)).json();
      await Promise.all(Object.entries(data.assets).map(([id, url]) => loadAsset(id, url)));
      projectName = name;
      reset(data.design);
      $("openDialog").close();
    });
    li.append(b);
    return li;
  }));
  if (!names.length) $("projects").innerHTML = "<p>Nothing saved yet.</p>";
  $("openDialog").showModal();
});

$("snapshot").onclick = () => {
  if (!preview) return toast("3D preview is not available");
  if (document.querySelector("main").dataset.layout === "pattern") return toast("Switch to Split or 3D first");
  download(preview.snapshot($("transparent").checked ? null : $("background").value), "mockitup.png");
};

$("export").onclick = safely(async () => {
  $("export").disabled = true;
  toast("Preparing print files…");
  try {
    const used = Object.fromEntries(store.design.layers.map(l => [l.asset, assets[l.asset]]));
    const response = await api("/api/export", json("POST", {
      design: store.design, assets: used, dpi: +$("dpi").value, include_fabric: $("withFabric").checked,
      pieces: PIECES.map(({ id, name, w, h, polygon }) => ({ id, name, w, h, polygon })),
    }));
    const url = URL.createObjectURL(await response.blob());
    download(url, "mockitup.zip");
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast("Export downloaded");
  } finally { $("export").disabled = false; }
});

document.addEventListener("keydown", e => {
  if (e.target.matches("input, textarea, select") || $("openDialog").open) return;
  const key = e.key.toLowerCase(), l = selectedLayer();
  if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
    e.preventDefault();
    step(key === "y" || e.shiftKey ? 1 : -1);
  } else if (key === "delete" || key === "backspace") { if (l) remove(l.id); }
  else if (key === "v") document.querySelector('[data-tool="select"]').click();
  else if (key === "h") document.querySelector('[data-tool="pan"]').click();
  else if (l && key.startsWith("arrow")) {
    e.preventDefault();
    const d = e.shiftKey ? 2 : 0.5;
    l.x += key === "arrowright" ? d : key === "arrowleft" ? -d : 0;
    l.y += key === "arrowdown" ? d : key === "arrowup" ? -d : 0;
    commit();
  }
});

sync();
addText();  // starter artwork
