import { CONFIG } from "./config.js";
import { PIECES, tracePiece, useGarment } from "./garment.js";
import { dressPiece } from "./fabrics.js";

export const assets = {};   // asset id -> image data URL
const images = {};          // asset id -> loaded <img>

const blank = () => ({
  color: CONFIG.defaultFabric, color2: "#141416", gradient: false,
  material: "Cotton", collar: null, layers: [],
});

export const store = { design: blank(), selected: null };
const listeners = [];
let history = [JSON.stringify(store.design)], cursor = 0;

export const onChange = fn => listeners.push(fn);
export const emit = () => { useGarment(store.design.garment); listeners.forEach(fn => fn()); };
export const uid = () => Math.random().toString(36).slice(2, 10);
export const selectedLayer = () => store.design.layers.find(l => l.id === store.selected);

// call after a finished edit so it can be undone
export function commit() {
  const snap = JSON.stringify(store.design);
  if (snap !== history[cursor]) {
    history = history.slice(0, cursor + 1);
    history.push(snap);
    if (history.length > 100) history.shift();
    cursor = history.length - 1;
  }
  emit();
}

export function step(direction) {
  const next = cursor + direction;
  if (next < 0 || next >= history.length) return;
  cursor = next;
  store.design = JSON.parse(history[cursor]);
  if (!selectedLayer()) store.selected = null;
  emit();
}

export const canStep = d => cursor + d >= 0 && cursor + d < history.length;

export function reset(design = blank()) {
  store.design = design;
  store.selected = null;
  history = [JSON.stringify(design)];
  cursor = 0;
  emit();
}

export function loadAsset(id, url) {
  assets[id] = url;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { images[id] = img; resolve(img); };
    img.onerror = () => reject(new Error("Could not read that image"));
    img.src = url;
  });
}

// Draws one piece (fabric + artwork) in centimetre coordinates.
export function paintPiece(ctx, piece) {
  const d = store.design;
  ctx.save();
  tracePiece(ctx, piece);
  ctx.clip();
  let fill = d.color;
  if (d.gradient) {
    fill = ctx.createLinearGradient(0, 0, 0, piece.h);
    fill.addColorStop(0, d.color);
    fill.addColorStop(1, d.color2);
  }
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, piece.w, piece.h);
  dressPiece(ctx, piece, d);
  for (const l of d.layers) {
    if (l.piece !== piece.id || !l.visible || !images[l.asset]) continue;
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.rot * Math.PI / 180);
    ctx.drawImage(images[l.asset], -l.w / 2, -l.h / 2, l.w, l.h);
    ctx.restore();
  }
  ctx.restore();
}

export async function addLayer(url, props) {
  const asset = uid();
  const img = await loadAsset(asset, url);
  const piece = PIECES.find(p => p.id === (selectedLayer()?.piece ?? "front")) ?? PIECES[0];
  const w = props.w ?? Math.min(24, piece.w * 0.6);
  const h = w * img.height / img.width;
  const layer = { id: uid(), piece: piece.id, x: piece.w / 2, y: piece.artY,
                  rot: 0, visible: true, ...props, asset, w, h };
  store.design.layers.push(layer);
  store.selected = layer.id;
  commit();
}
