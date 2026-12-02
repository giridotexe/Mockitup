// Fabric textures, denim washes and stitching. Used by both the 2D pattern and the 3D preview.
import { CONFIG } from "./config.js";
import { garment } from "./garment.js";

const TILE = 256, CM = 12.8;  // one texture tile covers 12.8 cm
const tiles = {};

// small repeatable random numbers, so the fabric looks the same on every redraw
const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function tile(kind) {
  if (tiles[kind]) return tiles[kind];
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const g = c.getContext("2d"), rand = random(7);
  const mark = (light, alpha, x, y, w, h) => {
    g.fillStyle = `rgba(${light ? "255,255,255" : "0,0,0"},${alpha})`;
    g.fillRect(x, y, w, h);
  };
  const specks = (count, alpha, size) => {
    for (let i = 0; i < count; i++) mark(rand() > 0.5, alpha * rand(), rand() * TILE, rand() * TILE, size, size);
  };
  if (kind === "denim") {
    for (let y = 0; y < TILE; y += 2)
      for (let x = 0; x < TILE; x += 2) {
        const twill = (x + y) % 8 < 4;
        mark(twill, (twill ? 0.17 : 0.13) * (0.4 + rand()), x, y, 2, 2);
      }
    for (let i = 0; i < 90; i++) mark(true, 0.1, Math.floor(rand() * TILE), rand() * TILE, 1.5, 15 + rand() * 50);
  } else if (kind === "fleece") {
    specks(5000, 0.22, 2.5);
  } else if (kind === "linen") {
    for (let i = 0; i < TILE; i += 3) {
      mark(rand() > 0.5, rand() * 0.2, 0, i, TILE, 1.5);
      mark(rand() > 0.5, rand() * 0.15, i, 0, 1.5, TILE);
    }
  } else if (kind === "corduroy") {
    for (let x = 0; x < TILE; x += 16) { mark(false, 0.3, x, 0, 5, TILE); mark(true, 0.12, x + 8, 0, 5, TILE); }
    specks(1500, 0.15, 2);
  } else if (kind === "knit") {
    for (let x = 0; x < TILE; x += 4) mark(false, 0.09, x, 0, 1.5, TILE);
    specks(1200, 0.1, 2);
  } else if (kind === "cotton") {
    specks(3500, 0.1, 2);
  }
  return tiles[kind] = c;
}

export const fabricOf = design => CONFIG.materials[design.material] ?? CONFIG.materials.Cotton;
export const weaveTile = design => tile(fabricOf(design).texture);

function stitch(ctx, points, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 0.18; ctx.setLineDash([0.55, 0.3]);
  for (const offset of [0, 0.55]) {  // twin needle
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x + offset, y + offset) : ctx.moveTo(x + offset, y + offset));
    ctx.stroke();
  }
  ctx.restore();
}

// Called after the base colour is painted and before the artwork.
export function dressPiece(ctx, piece, design) {
  const { texture } = fabricOf(design), denim = texture === "denim";
  const leg = piece.shape.kind === "leg", { w, h } = piece;
  const pattern = ctx.createPattern(tile(texture), "repeat");
  pattern.setTransform(new DOMMatrix().scale(CM / TILE));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, w, h);

  const wash = denim ? CONFIG.washes[design.wash ?? "Mid"] ?? 0 : 0;
  if (wash) {
    ctx.save();
    ctx.translate(w / 2, leg ? h * 0.36 : h * 0.5);
    ctx.scale(1, 2.4);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.22);
    fade.addColorStop(0, `rgba(225,235,250,${wash})`); fade.addColorStop(1, "rgba(225,235,250,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.restore();
    if (leg) {  // creases near the hips
      ctx.strokeStyle = `rgba(225,235,250,${wash * 0.8})`; ctx.lineWidth = 0.4;
      for (let i = 0; i < 4; i++) {
        const x = w / 2 - piece.shape.dir * 7, y = 21 + i * 2.6;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(w / 2, y + 0.5, w / 2 + piece.shape.dir * 7, y - 2); ctx.stroke();
      }
    }
  }

  const thread = denim ? CONFIG.denimThread : "rgba(0,0,0,.3)";
  if (leg) {
    const d = piece.shape.dir, at = f => w / 2 + d * w * f;
    stitch(ctx, [[0, 5.2], [w, 5.2]], thread);                                  // waistband
    stitch(ctx, [[at(0.25), 5], [at(0.25), h]], thread);                        // outer seam
    stitch(ctx, [[at(-0.25), 24], [at(-0.25), h]], thread);                     // inseam
    stitch(ctx, [[at(0.07), 5], [at(0.09), 10], [at(0.15), 13], [at(0.25), 14]], thread);  // front pocket
    stitch(ctx, [[at(-0.16), 5], [at(-0.16), 19], [at(-0.12), 24]], thread);    // fly
    const x = at(0.37);                                                         // back pocket
    stitch(ctx, [[x - 4.5, 12], [x + 4.5, 12], [x + 4.5, 22], [x, 25], [x - 4.5, 22], [x - 4.5, 12]], thread);
    stitch(ctx, [[0, h - 3], [w, h - 3]], thread);
  } else if (!garment.rib && (piece.shape.kind === "body" || piece.shape.kind === "sleeve")) {
    stitch(ctx, [[0, h - 2.8], [w, h - 2.8]], thread);
  }
}
