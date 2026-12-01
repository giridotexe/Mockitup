// Pattern pieces in centimetres. "shape" tells the 3D preview how to wrap each piece.
function curve(p0, c, p1, steps = 14) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, u = 1 - t;
    return [0, 1].map(k => u * u * p0[k] + 2 * u * t * c[k] + t * t * p1[k]);
  });
}

function piece(id, name, w, h, at, top, shape, artY = h * 0.4) {
  return { id, name, w, h, at, top, shape, artY, polygon: [...top, [w, h], [0, h]] };
}

function body(id, name, { w = 53, h = 73, neck, tank = false, at }) {
  const c = w / 2, half = tank ? 10 : 9, edge = tank ? 9 : 3.5, rise = tank ? 2 : 5;
  const top = [
    ...curve([0, 26], tank ? [10, 24] : [4.5, 21], [edge, rise]),
    ...curve([c - half, 0], [c - half + 1, neck], [c, neck]),
    ...curve([c, neck], [c + half - 1, neck], [c + half, 0]),
    ...curve([w - edge, rise], tank ? [w - 10, 24] : [w - 4.5, 21], [w, 26]),
  ];
  const side = id === "front" ? 1 : -1;
  return piece(id, name, w, h, at, top, { kind: "body", side, half }, 28);
}

function sleeve(id, name, h, at) {
  const top = [...curve([0, 12], [8, 10], [11, 5]), ...curve([11, 5], [18.5, -5], [26, 5]),
               ...curve([26, 5], [29, 10], [37, 12])];
  const dir = id === "right-sleeve" ? -1 : 1;
  return piece(id, name, 37, h, at, top, { kind: "sleeve", dir, long: h > 30 }, h > 30 ? 28 : 14);
}

function upper({ w = 53, h = 73, sleeves = 0, frontNeck = 11, tank = false }) {
  const row = sleeves ? sleeves + 16 : 0;
  const list = sleeves ? [sleeve("right-sleeve", "Right sleeve", sleeves, [8, 0]),
                          sleeve("left-sleeve", "Left sleeve", sleeves, [w + 16, 0])] : [];
  list.push(body("front", "Front", { w, h, tank, neck: tank ? 17 : frontNeck, at: [0, row] }),
            body("back", "Back", { w, h, tank, neck: tank ? 8 : 3.5, at: [w + 8, row] }));
  return list;
}

function hoodie() {
  const list = upper({ w: 58, h: 70, sleeves: 60 });
  const x = 132;
  list.push(
    piece("hood", "Hood", 50, 34, [x, 14],
          [...curve([0, 6], [12, -2], [25, 0]), ...curve([25, 0], [38, -2], [50, 6])], { kind: "hood" }, 20),
    piece("pocket", "Pocket", 34, 18, [x + 8, 76],
          [[0, 8], [7, 0], [27, 0], [34, 8]], { kind: "pocket" }, 10));
  return list;
}

function legs(h) {
  const top = curve([0, 1], [28, 3], [56, 1]);
  return [["right-leg", "Right leg", -1, 0], ["left-leg", "Left leg", 1, 64]].map(([id, name, dir, x]) =>
    piece(id, name, 56, h, [x, 0], top, { kind: "leg", dir }, h * 0.35));
}

export const GARMENTS = [
  { id: "tshirt", name: "T-shirt", note: "Crew neck", pieces: () => upper({ sleeves: 22 }) },
  { id: "fullsleeve", name: "Full sleeve", note: "Long sleeve tee", pieces: () => upper({ sleeves: 60 }) },
  { id: "sweatshirt", name: "Sweatshirt", note: "Ribbed hem", rib: true, pieces: () => upper({ w: 58, h: 70, sleeves: 60, frontNeck: 9 }) },
  { id: "hoodie", name: "Hoodie", note: "Pullover", rib: true, pieces: hoodie },
  { id: "tank", name: "Tank top", note: "Sleeveless", pieces: () => upper({ tank: true }) },
  { id: "pants", name: "Pants", note: "Straight fit", pieces: () => legs(100) },
  { id: "shorts", name: "Shorts", note: "Above knee", pieces: () => legs(48) },
];

// The list of pieces for the garment on screen. It is refilled when the garment changes.
export const PIECES = [];
export let garment = null;
export function useGarment(id = "tshirt") {
  if (garment?.id === id) return;
  garment = GARMENTS.find(g => g.id === id) ?? GARMENTS[0];
  PIECES.splice(0, PIECES.length, ...garment.pieces());
}
useGarment();

export function topAt(piece, x) {
  const t = piece.top;
  for (let i = 1; i < t.length; i++) {
    const [x0, y0] = t[i - 1], [x1, y1] = t[i];
    if (x >= x0 && x <= x1) return x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return t[t.length - 1][1];
}

export function tracePiece(ctx, piece) {
  ctx.beginPath();
  piece.polygon.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
}
