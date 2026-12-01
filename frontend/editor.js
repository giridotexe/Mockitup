// The 2D sewing pattern: drawing, selecting, moving, resizing and rotating.
import { CONFIG } from "./config.js";
import { PIECES, tracePiece } from "./garment.js";
import { store, paintPiece, selectedLayer, emit, commit, onChange } from "./state.js";

export function createEditor(canvas, zoomLabel) {
  const ctx = canvas.getContext("2d");
  const view = { x: 0, y: 0, s: 6 };  // s = screen pixels per cm
  const RULER = 24;
  let fitted = 6, drag = null, tool = "select", unit = "cm";

  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const pieceOf = layer => PIECES.find(p => p.id === layer.piece);
  const toScreen = (x, y) => [view.x + x * view.s, view.y + y * view.s];

  // corner and rotate handle positions on screen
  function handles(l) {
    const p = pieceOf(l), a = l.rot * Math.PI / 180;
    const at = (dx, dy) => toScreen(p.at[0] + l.x + dx * Math.cos(a) - dy * Math.sin(a),
                                    p.at[1] + l.y + dx * Math.sin(a) + dy * Math.cos(a));
    const w = l.w / 2, h = l.h / 2;
    return { corners: [at(-w, -h), at(w, -h), at(w, h), at(-w, h)],
             top: at(0, -h), rotate: at(0, -h - 24 / view.s) };
  }

  function ruler(W, H) {
    const per = { cm: 1, mm: 0.1, in: 2.54 }[unit];  // cm in one unit
    const nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
    const gap = nice.find(n => n * per * view.s >= 55) ?? 1000;
    ctx.fillStyle = css("--panel");
    ctx.fillRect(0, 0, W, RULER); ctx.fillRect(0, 0, RULER, H);
    ctx.fillStyle = css("--muted"); ctx.strokeStyle = css("--line");
    ctx.font = "10px Inter, sans-serif"; ctx.textAlign = "center";
    for (const vertical of [false, true]) {
      const origin = vertical ? view.y : view.x, size = vertical ? H : W, px = gap * per * view.s;
      for (let i = Math.ceil((RULER - origin) / px); origin + i * px < size; i++) {
        const at = origin + i * px;
        ctx.save();
        ctx.translate(vertical ? 11 : at, vertical ? at : 12);
        if (vertical) ctx.rotate(-Math.PI / 2);
        ctx.fillText(i * gap, 0, 0);
        ctx.restore();
        ctx.beginPath();
        if (vertical) { ctx.moveTo(19, at); ctx.lineTo(RULER, at); }
        else { ctx.moveTo(at, 19); ctx.lineTo(at, RULER); }
        ctx.stroke();
      }
    }
    ctx.fillRect(0, 0, 0, 0);
    ctx.fillStyle = css("--panel"); ctx.fillRect(0, 0, RULER, RULER);
    ctx.fillStyle = css("--muted"); ctx.fillText(unit, 12, 15);
  }

  const length = cm => unit === "cm" ? +cm.toFixed(0) : unit === "mm" ? Math.round(cm * 10) : +(cm / 2.54).toFixed(1);

  function draw() {
    const W = canvas.clientWidth, H = canvas.clientHeight, r = devicePixelRatio || 1;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * r) || canvas.height !== Math.round(H * r)) {
      canvas.width = Math.round(W * r); canvas.height = Math.round(H * r);
    }
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = css("--line");
    const dot = 5 * view.s;
    for (let x = ((view.x % dot) + dot) % dot; x < W; x += dot)
      for (let y = ((view.y % dot) + dot) % dot; y < H; y += dot) ctx.fillRect(x, y, 1.5, 1.5);

    for (const p of PIECES) {
      ctx.save();
      ctx.translate(...toScreen(...p.at));
      ctx.scale(view.s, view.s);
      paintPiece(ctx, p);
      tracePiece(ctx, p);
      ctx.strokeStyle = css("--muted"); ctx.lineWidth = 1.2 / view.s; ctx.stroke();
      ctx.setLineDash([5 / view.s, 5 / view.s]); ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.beginPath(); ctx.moveTo(p.w / 2, -2); ctx.lineTo(p.w / 2, p.h + 1); ctx.stroke();
      ctx.restore();
      const [cx, by] = toScreen(p.at[0] + p.w / 2, p.at[1] + p.h);
      ctx.textAlign = "center";
      ctx.fillStyle = css("--text"); ctx.font = "600 12px Inter, sans-serif";
      ctx.fillText(p.name, cx, by + 16);
      ctx.fillStyle = css("--muted"); ctx.font = "11px Inter, sans-serif";
      ctx.fillText(`${length(p.w)} × ${length(p.h)} ${unit}`, cx, by + 31);
    }

    const l = selectedLayer();
    if (l && l.visible) {
      const h = handles(l);
      ctx.strokeStyle = CONFIG.accent; ctx.lineWidth = 1.5; ctx.fillStyle = "#fff";
      ctx.beginPath(); h.corners.forEach((c, i) => i ? ctx.lineTo(...c) : ctx.moveTo(...c)); ctx.closePath();
      ctx.moveTo(...h.top); ctx.lineTo(...h.rotate); ctx.stroke();
      for (const c of [...h.corners, h.rotate]) {
        ctx.beginPath(); ctx.arc(...c, 5, 0, 7); ctx.fill(); ctx.stroke();
      }
    }
    ruler(W, H);
  }

  function fit() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    const worldW = Math.max(...PIECES.map(p => p.at[0] + p.w)), worldH = Math.max(...PIECES.map(p => p.at[1] + p.h)) + 8;
    view.s = fitted = Math.max(1, Math.min((W - 100) / worldW, (H - 110) / worldH));
    view.x = (W - worldW * view.s) / 2 + 20;
    view.y = (H - worldH * view.s) / 2;
    refresh();
  }

  function zoom(factor, px = canvas.clientWidth / 2, py = canvas.clientHeight / 2) {
    const s = Math.min(60, Math.max(1.5, view.s * factor));
    view.x = px - (px - view.x) * s / view.s;
    view.y = py - (py - view.y) * s / view.s;
    view.s = s;
    refresh();
  }

  function refresh() {
    zoomLabel.textContent = Math.round(view.s / fitted * 100) + "%";
    draw();
  }

  // pointer position inside a layer, un-rotated, in cm from its centre
  function local(l, wx, wy) {
    const p = pieceOf(l), a = -l.rot * Math.PI / 180;
    const dx = wx - p.at[0] - l.x, dy = wy - p.at[1] - l.y;
    return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
  }

  canvas.addEventListener("pointerdown", e => {
    canvas.setPointerCapture(e.pointerId);
    const sx = e.offsetX, sy = e.offsetY;
    const wx = (sx - view.x) / view.s, wy = (sy - view.y) / view.s;
    if (tool === "pan" || e.button === 1) { drag = { type: "pan", sx, sy }; return; }
    const near = c => Math.hypot(c[0] - sx, c[1] - sy) < 10;
    const sel = selectedLayer();
    if (sel && sel.visible) {
      const h = handles(sel);
      if (near(h.rotate)) { drag = { type: "rotate", l: sel }; return; }
      if (h.corners.some(near)) {
        drag = { type: "size", l: sel, w: sel.w, h: sel.h, d: Math.hypot(...local(sel, wx, wy)) };
        return;
      }
    }
    const hit = [...store.design.layers].reverse().find(l => {
      if (!l.visible) return false;
      const [x, y] = local(l, wx, wy);
      return Math.abs(x) <= l.w / 2 && Math.abs(y) <= l.h / 2;
    });
    store.selected = hit?.id ?? null;
    if (hit) {
      const p = pieceOf(hit);
      drag = { type: "move", l: hit, ox: wx - p.at[0] - hit.x, oy: wy - p.at[1] - hit.y };
    } else drag = { type: "pan", sx, sy };
    emit();
  });

  canvas.addEventListener("pointermove", e => {
    if (!drag) return;
    const sx = e.offsetX, sy = e.offsetY;
    const wx = (sx - view.x) / view.s, wy = (sy - view.y) / view.s;
    const l = drag.l;
    if (drag.type === "pan") {
      view.x += sx - drag.sx; view.y += sy - drag.sy;
      drag.sx = sx; drag.sy = sy;
      return draw();
    }
    if (drag.type === "move") {
      // dropping onto another piece moves the artwork to it
      const over = PIECES.find(p => wx >= p.at[0] && wx <= p.at[0] + p.w && wy >= p.at[1] && wy <= p.at[1] + p.h);
      const p = over ?? pieceOf(l);
      l.piece = p.id;
      l.x = wx - p.at[0] - drag.ox; l.y = wy - p.at[1] - drag.oy;
      if (Math.abs(l.x - p.w / 2) < 6 / view.s) l.x = p.w / 2;  // snap to centre
    } else if (drag.type === "size") {
      const k = Math.max(0.05, Math.hypot(...local(l, wx, wy)) / drag.d);
      l.w = Math.min(150, Math.max(1, drag.w * k)); l.h = drag.h * l.w / drag.w;
    } else {
      const p = pieceOf(l);
      let a = Math.atan2(wy - p.at[1] - l.y, wx - p.at[0] - l.x) * 180 / Math.PI + 90;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      l.rot = Math.round(((a + 540) % 360) - 180);
    }
    emit();
  });

  const end = () => { if (drag && drag.type !== "pan") commit(); drag = null; };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
  }, { passive: false });

  new ResizeObserver(fit).observe(canvas);
  onChange(draw);

  return {
    fit, zoom, draw,
    setTool: t => { tool = t; canvas.style.cursor = t === "pan" ? "grab" : "default"; },
    setUnit: u => { unit = u; draw(); },
  };
}
