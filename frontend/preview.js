// 3D preview. Each garment is built from the same pieces shown in the 2D editor.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PIECES, garment, topAt } from "./garment.js";
import { store, paintPiece, onChange } from "./state.js";
import { fabricOf, weaveTile } from "./fabrics.js";

const clamp = (t, a = 0, b = 1) => Math.min(b, Math.max(a, t));
const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const power = (n, e) => Math.sign(n) * Math.pow(Math.abs(n), e);
const find = id => PIECES.find(p => p.id === id);

// leg widths for each fit: [thigh, hem] radius
const FITS = {
  long:  { Slim: [8.2, 4.6], Straight: [9.2, 6.4], Wide: [10.2, 9.6] },
  short: { Slim: [8.2, 6.8], Straight: [9.2, 8.4], Wide: [10.4, 10.8] },
};

function bodyPoint(p, u, v) {
  const half = p.w / 2, x = u - half, ax = Math.abs(x), tank = garment.id === "tank";
  const neck = p.shape.half, armIn = tank ? 9 : 3.5, rise = tank ? 2 : 5, tip = half - armIn;
  // height of the shoulder seam above this point; front and back meet there
  const seam = ax < neck ? 0 : rise * clamp((ax - neck) / (tip - neck));
  const swell = smooth((v - seam) / 15);
  const round = Math.pow(Math.max(0, 1 - (x / half) ** 2), 0.45);

  const t = clamp((v - 26) / (p.h - 26));
  const width = garment.rib
    ? 1 + 0.035 * Math.sin(Math.PI * t) - 0.09 * smooth((t - 0.8) / 0.18)   // blousy, tight at the hem
    : 1 - 0.05 * Math.sin(Math.PI * clamp(t * 1.2)) + 0.012 * smooth((t - 0.7) / 0.3);

  const drape = 0.75 * Math.sin(x * 0.4 + 2.2 * Math.sin(v * 0.065)) * smooth((v - 32) / 30);
  const armpit = 0.65 * Math.sin(ax * 0.55 - v * 0.6) * Math.exp(-((ax - half * 0.72) ** 2 + (v - 33) ** 2) / 80);
  const blouse = garment.rib ? 1.3 * Math.exp(-((v - p.h + 11) ** 2) / 14) : 0;
  const depth = garment.rib ? 8 : 6.6;
  const z = 0.15 + (depth * round + (drape + armpit + blouse) * round) * swell;
  const hang = 0.9 * Math.pow(v / p.h, 6) * Math.cos(x / half * Math.PI / 2);
  return [p.shape.side * x * width, 36.5 - v - hang, p.shape.side * z];
}

// turns a point on the flat pattern (u, v) into a point in 3D
const SHAPES = {
  body: bodyPoint,

  // lofted from the armhole of the body to the cuff, so there is no gap at the shoulder
  sleeve(p, u, v) {
    const { dir, long } = p.shape, front = find("front"), isFront = (dir > 0) === (u < p.w / 2);
    const panel = isFront ? front : find("back");
    const s = clamp(u < p.w / 2 ? u / (p.w / 2) : (p.w - u) / (p.w / 2));  // 0 underarm, 1 shoulder
    const q = 1 - s;
    const inset = 2 * q * s * 4.5 + s * s * 3.5, drop = q * q * 26 + 2 * q * s * 21 + s * s * 5;
    const onLeft = (dir < 0) === isFront;
    const start = bodyPoint(panel, onLeft ? inset : panel.w - inset, drop);

    const angle = (long ? 71 : 43) * Math.PI / 180, length = long ? 55 : 17;
    const along = [dir * Math.cos(angle), -Math.sin(angle)];
    const out = [dir * Math.sin(angle), Math.cos(angle)];
    const theta = (u / p.w - 0.5) * 2 * Math.PI, side = isFront ? 1 : -1;
    const radius = long ? (garment.rib ? 4.8 : 4.4) : 6.4;
    const end = [dir * (front.w / 2 - 1.7) + along[0] * length + out[0] * Math.cos(theta) * radius,
                 21 + along[1] * length + out[1] * Math.cos(theta) * radius,
                 side * Math.abs(Math.sin(theta)) * radius * 0.7];

    const t = clamp((v - topAt(p, u)) / (p.h - topAt(p, u)));
    const fat = Math.pow(Math.sin(Math.PI * t), 0.75) * (long ? (garment.rib ? 3.6 : 2.5) : 2.4);
    const crease = long ? 0.5 * Math.sin(t * 60 + theta * 2) * Math.exp(-(((t - 0.58) / 0.13) ** 2)) : 0;
    const point = start.map((a, i) => mix(a, end[i], t));
    point[0] += out[0] * Math.cos(theta) * (fat * 0.3 + crease);
    point[1] += out[1] * Math.cos(theta) * (fat * 0.3 + crease);
    point[2] += side * Math.abs(Math.sin(theta)) * (fat + crease);
    return point;
  },

  // wraps right around the neck and stands tall at the back
  hood(p, u, v) {
    const top = topAt(p, u), t = clamp((p.h - v) / (p.h - top));  // 0 at the neck, 1 at the rim
    const angle = (u / p.w - 0.5) * 2 * Math.PI * 0.975;          // 0 = centre back
    const s = Math.sin(angle), c = Math.cos(angle);
    const panel = find(c > 0 ? "back" : "front"), half = panel.shape.half;
    const bu = clamp(panel.w / 2 + (c > 0 ? 1 : -1) * s * half, panel.w / 2 - half, panel.w / 2 + half);
    const base = bodyPoint(panel, bu, topAt(panel, bu));
    const back = Math.pow(Math.max(0, c), 1.3), fore = Math.max(0, -c);
    const rim = [-s * half * (1.35 + 0.25 * back), base[1] + 1.2 + 15 * back + 4.5 * s * s,
                 base[2] - 5 * back + 1.6 * fore];
    const puff = Math.sin(Math.PI * t) * (1.2 + 5.5 * back);
    return [mix(base[0], rim[0], t) - s * puff * 0.55,
            mix(base[1], rim[1], t) + puff * 0.25 * back,
            mix(base[2], rim[2], t) - c * puff + 0.35 * Math.sin(angle * 5) * Math.sin(Math.PI * t)];
  },

  pocket(p, u, v) {
    const front = find("front");
    const [x, y, z] = bodyPoint(front, front.w / 2 - p.w / 2 + u, front.h - 25 + v);
    return [x, y, z + 0.5 + 0.5 * Math.sin(Math.PI * u / p.w) * v / p.h];
  },

  // square hips that meet in the middle, then two separate legs
  leg(p, u, v) {
    const { dir } = p.shape, long = p.h > 60, theta = (u / p.w - 0.5) * 2 * Math.PI;
    const s = Math.sin(theta), c = Math.cos(theta), inward = s * dir < 0;
    const wide = mix(15.2, 18, smooth(v / 20)), deep = mix(6, 7.8, smooth(v / 22));
    const hip = [dir * wide / 2 + power(s, inward ? 0.2 : 0.75) * wide / 2, power(c, inward ? 0.3 : 0.75) * deep];

    const [thigh, hem] = FITS[long ? "long" : "short"][store.design.fit ?? "Straight"];
    const down = smooth((v - 30) / (p.h - 30));
    const r = mix(thigh, hem, long ? Math.pow(clamp((v - 30) / (p.h - 30)), 0.75) : down);
    const centre = dir * mix(9.3, Math.max(long ? 11.5 : 10.4, hem + 1.8), down);
    const leg = [centre + s * r, c * r * 0.76];

    const k = smooth((v - 17) / 19);
    const knee = long ? 0.22 * Math.sin(v * 1.15 + s) * Math.exp(-(((v - 55) / 6) ** 2)) : 0;
    const stack = long ? 0.18 * Math.sin(v * 1.25 + theta * 1.5) * smooth((v - p.h + 18) / 12) : 0;
    const crotch = 0.2 * Math.sin(v * 0.9 - dir * theta * 3) * Math.exp(-(((v - 28) / 6) ** 2));
    const fold = knee + stack + crotch;
    return [mix(hip[0], leg[0], k) + s * fold, (long ? 40 : 26) - v * (long ? 0.86 : 0.9),
            mix(hip[1], leg[1], k) + c * fold];
  },
};

const at = (p, u, v) => new THREE.Vector3(...SHAPES[p.shape.kind](p, u, v));

// a point pushed slightly away from the fabric, for bands and stitched edges
function raised(p, u, v, lift) {
  const e = 0.25, u0 = clamp(u - e, 0, p.w), u1 = clamp(u + e, 0, p.w);
  const v0 = Math.max(topAt(p, u), v - e), v1 = Math.min(p.h, v + e);
  const normal = at(p, u, v1).sub(at(p, u, v0)).cross(at(p, u1, v).sub(at(p, u0, v))).normalize();
  return at(p, u, v).addScaledVector(normal, lift);
}

function mesh2d(nu, nv, point) {
  const positions = [], uvs = [], index = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const { position, uv } = point(i / nu, j / nv);
    positions.push(position.x, position.y, position.z);
    uvs.push(...uv);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1;
    index.push(a, b, c, c, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function bumpTexture(source, repeatX, repeatY) {
  const t = new THREE.CanvasTexture(source);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  return t;
}

function ribCanvas() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  for (let x = 0; x < 64; x++) {
    const n = Math.round(128 + 110 * Math.sin(x / 64 * Math.PI * 16));
    g.fillStyle = `rgb(${n},${n},${n})`; g.fillRect(x, 0, 1, 64);
  }
  return c;
}

function shadowSprite() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), fade = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  fade.addColorStop(0, "rgba(20,10,50,.35)"); fade.addColorStop(1, "rgba(20,10,50,0)");
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 40),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -55;
  return floor;
}

export function createPreview(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 1000);
  const home = () => camera.position.set(0, 6, 180);
  home();
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 70; controls.maxDistance = 320;

  const ambient = new THREE.HemisphereLight(0xffffff, 0x55506a, 1.45);
  const key = new THREE.DirectionalLight(0xffffff, 1.8); key.position.set(-70, 60, 80);
  const rim = new THREE.DirectionalLight(0xffffff, 0.9); rim.position.set(70, 10, -90);
  const shirt = new THREE.Group();
  shirt.position.y = -4;
  scene.add(ambient, key, rim, shirt, shadowSprite());

  const lining = new THREE.MeshStandardMaterial({ side: THREE.BackSide, roughness: 1 });
  const rib = new THREE.MeshStandardMaterial({ roughness: 0.95, bumpMap: bumpTexture(ribCanvas(), 6, 1), bumpScale: 1.2, side: THREE.DoubleSide });
  const thread = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f2f8, roughness: 0.5 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xaaaab5, metalness: 0.8, roughness: 0.3 });
  const weaves = new Map();  // fabric canvas -> bump texture
  let surfaces = [], built = null, showHanger = true, hanger = new THREE.Group();

  const add = (geometry, material, parent = shirt) => {
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  };
  const tube = (points, radius, material, closed = false, parent = shirt) => {
    const path = new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : new THREE.Vector3(...p)), closed);
    return add(new THREE.TubeGeometry(path, 140, radius, 10, closed), material, parent);
  };
  const edge = (p, u0, u1, v, lift = 0.15, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
    const u = mix(u0, u1, i / n);
    return raised(p, u, v ?? topAt(p, u), lift);
  });
  // a strip of fabric lying on a piece, between the heights from(u) and to(u)
  const band = (p, u0, u1, from, to, material, lift = 0.28) => add(mesh2d(80, 5, (a, b) => {
    const u = mix(u0, u1, a), v = mix(from(u), to(u), b);
    return { position: raised(p, u, v, lift),
             uv: material === rib ? [a * (u1 - u0) / 10, b] : [u / p.w, 1 - v / p.h] };
  }), material);

  function topTrims(front, back) {
    for (const p of [front, back]) {
      const u0 = p.w / 2 - p.shape.half, u1 = p.w / 2 + p.shape.half;
      const depth = garment.rib ? 2.4 : 1.8;
      band(p, u0, u1, u => topAt(p, u), u => topAt(p, u) + depth, rib);
      tube(edge(p, u0, u1, null, 0.25), 0.4, rib);
      tube(edge(p, u0, u1, null, 0.35).map((v, i) => v.setY(v.y - depth)), 0.09, thread);
      if (garment.rib) band(p, 0, p.w, () => p.h - 5.5, () => p.h, rib, 0.4);
    }
    for (const p of PIECES.filter(p => p.shape.kind === "sleeve")) {
      tube(edge(p, 0, p.w, null, 0.12), 0.16, thread);  // armhole seam
      if (p.shape.long) band(p, 0, p.w, () => p.h - (garment.rib ? 5.5 : 3.5), () => p.h, rib, 0.35);
    }
  }

  function hoodieTrims(front) {
    const hood = find("hood"), pocket = find("pocket");
    tube(edge(hood, 0, hood.w, null, 0, 70), 0.75, surfaces.find(s => s.piece === hood).plain);
    for (const dir of [-1, 1]) {  // drawstrings with metal tips
      const cord = [10.5, 14, 19, 25, 31].map((v, i) => {
        const [x, y, z] = bodyPoint(front, front.w / 2 + dir * (3 + i * 0.25), v);
        return [x + Math.sin(i * 1.7 + dir) * 0.45, y, z + 1];
      });
      tube(cord, 0.32, white);
      const tip = cord[cord.length - 1];
      tube([tip, [tip[0], tip[1] - 2.2, tip[2]]], 0.45, metal);
    }
    pocket.polygon.forEach(([u, v], i, all) => {
      const [a, b] = all[(i + 1) % all.length];
      tube(Array.from({ length: 13 }, (_, k) => raised(pocket, mix(u, a, k / 12), mix(v, b, k / 12), 0.1)), 0.18, thread);
    });
  }

  function legTrims(legs) {
    const denim = fabricOf(store.design).texture === "denim";
    for (const { piece: p, material } of legs) {
      band(p, 0, p.w, u => topAt(p, u), u => topAt(p, u) + 4, material, 0.35);
      tube(edge(p, 0, p.w, null, 0.35), 0.22, thread);
      tube(edge(p, 0, p.w, p.h, 0.1), 0.2, thread);
      for (const f of [-0.12, 0.14, 0.38]) {  // belt loops
        const u = p.w / 2 + p.shape.dir * p.w * f;
        tube([0.3, 2.5, 5].map(v => raised(p, u, v, 0.8)), 0.45, material);
      }
    }
    if (denim) {  // button on the waistband
      const p = legs[0].piece, button = add(new THREE.SphereGeometry(0.9, 20, 14), metal);
      button.position.copy(raised(p, p.w / 2 - p.shape.dir * p.w * 0.17, 3.2, 0.7));
      button.scale.z = 0.5;
    }
  }

  function addHanger(front, legs) {
    hanger = new THREE.Group();
    const hook = y => tube([[0, y, 0], [0, y + 7, 0], [2.6, y + 10, 0], [0, y + 13, 0], [-2.6, y + 11.5, 0]], 0.35, metal, false, hanger);
    if (front) {
      tube([[-11, 29.5, 0], [-6, 33, 0], [0, 35.5, 0], [6, 33, 0], [11, 29.5, 0]], 0.8, white, false, hanger).scale.z = 0.25;
      hook(35.5);
    } else {
      const y = (legs[0].piece.h > 60 ? 40 : 26) + 1;
      tube([[-15, y - 2, 0], [0, y + 4, 0], [15, y - 2, 0]], 0.55, white, false, hanger);
      hook(y + 4);
    }
    hanger.visible = showHanger;
    shirt.add(hanger);
  }

  function build() {
    shirt.traverse(o => o.geometry?.dispose());
    for (const s of surfaces) { s.map.dispose(); s.material.dispose(); s.plain.dispose(); }
    shirt.clear();
    surfaces = PIECES.map(piece => {
      const canvas = document.createElement("canvas");
      canvas.width = piece.w * 18; canvas.height = piece.h * 18;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const material = new THREE.MeshStandardMaterial({ map, side: THREE.FrontSide });
      const plain = new THREE.MeshStandardMaterial({ roughness: 0.95 });
      const geometry = mesh2d(piece.shape.kind === "body" ? 100 : 80, 120, (a, b) => {
        const u = piece.w * a, top = topAt(piece, u), v = mix(top, piece.h, b);
        return { position: at(piece, u, v), uv: [a, 1 - v / piece.h] };
      });
      add(geometry, material);
      add(geometry, lining);
      return { piece, canvas, map, material, plain };
    });
    const front = find("front"), legs = surfaces.filter(s => s.piece.shape.kind === "leg");
    if (front) topTrims(front, find("back"));
    if (find("hood")) hoodieTrims(front);
    if (legs.length) legTrims(legs);
    addHanger(front, legs);
  }

  let dirty = true, goal = null;
  function repaint() {
    const d = store.design, m = fabricOf(d), source = weaveTile(d);
    if (!weaves.has(source)) weaves.set(source, bumpTexture(source, 4, 5));
    const key = [garment.id, d.fit, m.texture].join();
    const rebuild = built !== key;
    if (rebuild) { build(); built = key; }
    for (const s of surfaces) {
      const g = s.canvas.getContext("2d");
      g.setTransform(18, 0, 0, 18, 0, 0);
      g.fillStyle = d.color; g.fillRect(0, 0, s.piece.w, s.piece.h);
      paintPiece(g, s.piece);
      s.map.needsUpdate = true;
      Object.assign(s.material, { roughness: m.roughness, metalness: m.metalness, bumpMap: weaves.get(source), bumpScale: m.bump });
      s.material.needsUpdate = true;
      s.plain.color.set(d.color);
    }
    rib.color.set(d.collar ?? d.color).multiplyScalar(d.collar ? 1 : 0.78);
    thread.color.set(d.color).multiplyScalar(0.6);
    if (m.texture === "denim") thread.color.set("#c08a45");
    lining.color.set(d.color).multiplyScalar(0.4);
  }
  onChange(() => dirty = true);

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.zoom = Math.min(1, camera.aspect * 0.97);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  controls.addEventListener("start", () => goal = null);

  renderer.setAnimationLoop(() => {
    if (dirty) { dirty = false; repaint(); }
    if (goal !== null) {
      const r = Math.hypot(camera.position.x, camera.position.z);
      let a = Math.atan2(camera.position.x, camera.position.z);
      const diff = Math.atan2(Math.sin(goal - a), Math.cos(goal - a));
      a += diff * 0.14;
      camera.position.x = r * Math.sin(a); camera.position.z = r * Math.cos(a);
      camera.position.y *= 0.9;
      if (Math.abs(diff) < 0.002) goal = null;
    }
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    view: name => goal = { front: 0, side: Math.PI / 2, back: Math.PI }[name],
    reset() { home(); goal = null; },
    spin: on => controls.autoRotate = on,
    light: k => { ambient.intensity = 1.45 * k; key.intensity = 1.8 * k; rim.intensity = 0.9 * k; },
    hanger: on => { showHanger = on; hanger.visible = on; },
    snapshot(background) {
      renderer.render(scene, camera);
      const src = renderer.domElement, out = document.createElement("canvas");
      out.width = src.width; out.height = src.height;
      const g = out.getContext("2d");
      if (background) { g.fillStyle = background; g.fillRect(0, 0, out.width, out.height); }
      g.drawImage(src, 0, 0);
      return out.toDataURL("image/png");
    },
  };
}
