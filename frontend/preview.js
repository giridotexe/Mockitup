// 3D preview. Each garment is built from the same pieces shown in the 2D editor.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CONFIG } from "./config.js";
import { PIECES, garment, topAt } from "./garment.js";
import { store, paintPiece, onChange } from "./state.js";

const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function bodyPoint(p, u, v) {
  const half = p.w / 2, x = u - half, y = 36.5 - v;
  const round = Math.pow(Math.max(0, 1 - (x / half) ** 2), 0.45);
  // thickness is measured from the shoulder line, so the neck cut-out doesn't dent the chest
  const edge = Math.abs(x) < p.shape.half ? 0 : topAt(p, u);
  const shoulder = smooth((v - edge) / 14);
  const folds = 0.45 * Math.sin(x * 0.28 + y * 0.11) * Math.sin(y * 0.17) * round;
  return [p.shape.side * x, y, p.shape.side * (0.15 + 7 * round * shoulder + folds * shoulder)];
}

// turns a point on the flat pattern (u, v) into a point in 3D
const SHAPES = {
  body: bodyPoint,
  sleeve(p, u, v) {
    const { dir, long } = p.shape, angle = (long ? 66 : 40) * Math.PI / 180;
    const along = [dir * Math.cos(angle), -Math.sin(angle)];
    const out = [dir * Math.sin(angle), Math.cos(angle)];
    const shoulder = PIECES.find(q => q.id === "front").w / 2 - 4.5;
    const r = mix(10, long ? 4.4 : 6.2, v / p.h), theta = (u / p.w - 0.5) * 2 * Math.PI;
    const away = long ? dir * 8 * smooth(v / 26) : 0;  // keeps long sleeves clear of the body
    return [dir * shoulder - out[0] * 10 + away + along[0] * v + out[0] * Math.cos(theta) * r,
            31 - out[1] * 10 + along[1] * v + out[1] * Math.cos(theta) * r,
            -dir * Math.sin(theta) * r * (0.06 + 0.56 * smooth(v / 18))];
  },
  hood(p, u, v) {
    const top = topAt(p, u), t = (v - top) / (p.h - top), x = u / p.w - 0.5;
    const width = mix(18, 30, Math.sin(Math.PI * Math.min(1, t * 0.9))) * (1 - 0.5 * t * t);
    const neck = 36.4 - 3.2 * Math.cos(x * Math.PI);  // follows the back neckline
    const lift = 30 * Math.sin(Math.PI * t) * (1 - t) * Math.cos(x * 1.6);
    return [-x * width, mix(neck, 11, t) + lift, -(1 + 8.5 * smooth(t * 2.5) - 2 * t)];
  },
  pocket(p, u, v) {
    const front = PIECES.find(q => q.id === "front");
    const [x, y, z] = bodyPoint(front, front.w / 2 - p.w / 2 + u, front.h - 24 + v);
    return [x, y, z + 0.7];
  },
  leg(p, u, v) {
    const t = v / p.h, long = p.h > 60, theta = (u / p.w - 0.5) * 2 * Math.PI;
    const rx = mix(9.4, long ? 5.8 : 8, smooth(t)), rz = mix(7, long ? 4.5 : 6, t);
    const cx = p.shape.dir * mix(8.6, long ? 12.5 : 10.5, smooth(t * 1.4));
    return [cx + Math.sin(theta) * rx, (long ? 37 : 24) - v * (long ? 0.84 : 0.9),
            Math.cos(theta) * rz + 0.35 * Math.sin(v * 0.35) * Math.sin(theta * 2)];
  },
};

function grid(piece, nu = 80, nv = 90) {
  const positions = [], uvs = [], index = [];
  for (let i = 0; i <= nu; i++) {
    const u = piece.w * i / nu, top = topAt(piece, u);
    for (let j = 0; j <= nv; j++) {
      const v = top + (piece.h - top) * j / nv;
      positions.push(...SHAPES[piece.shape.kind](piece, u, v));
      uvs.push(u / piece.w, 1 - v / piece.h);
    }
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

function weaveTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d"), data = g.createImageData(128, 128);
  for (let i = 0; i < data.data.length; i += 4) {
    const x = (i / 4) % 128, y = Math.floor(i / 512);
    const n = 128 + (x % 3 === 0 ? 40 : 0) + (y % 2 ? -25 : 25) + Math.random() * 40;
    data.data.set([n, n, n, 255], i);
  }
  g.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 6);
  return t;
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
  floor.position.y = -52;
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

  const ambient = new THREE.HemisphereLight(0xffffff, 0x55506a, 1.5);
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(-60, 70, 90);
  const rim = new THREE.DirectionalLight(0xffffff, 0.9); rim.position.set(70, 10, -90);
  const shirt = new THREE.Group();
  shirt.position.y = -4;
  scene.add(ambient, key, rim, shirt, shadowSprite());

  const weave = weaveTexture();
  const lining = new THREE.MeshStandardMaterial({ side: THREE.BackSide, roughness: 1 });
  const rib = new THREE.MeshStandardMaterial({ roughness: 0.9, bumpMap: weave });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f2f8, roughness: 0.5 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xaaaab5, metalness: 0.8, roughness: 0.3 });
  let surfaces = [], built = null, showHanger = true, hanger = new THREE.Group();

  const tube = (points, radius, material, closed = false, parent = shirt) => {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, 140, radius, 10, closed), material);
    parent.add(mesh);
    return mesh;
  };
  const row = (piece, from, to, v, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
    const u = mix(from, to, i / n);
    return SHAPES[piece.shape.kind](piece, u, v ?? topAt(piece, u));
  });

  // a flat ribbed band lying on the fabric along the neckline
  function collar(p, depth) {
    const steps = 48, positions = [], uvs = [], index = [];
    for (let i = 0; i <= steps; i++) {
      const u = p.w / 2 + p.shape.half * (2 * i / steps - 1);
      for (const j of [0, 1, 2, 3]) {
        const [x, y, z] = bodyPoint(p, u, topAt(p, u) + depth * j / 3);
        positions.push(x, y, z + p.shape.side * 0.22);
        uvs.push(i / steps * 3, j / 12);
      }
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < 3; j++) {
      const a = i * 4 + j, b = a + 1, c = a + 4, d = c + 1;
      index.push(a, b, c, c, b, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    shirt.add(new THREE.Mesh(g, rib));
  }

  function trims() {
    const [front, back] = ["front", "back"].map(id => PIECES.find(p => p.id === id));
    if (front) {
      const neck = p => row(p, p.w / 2 - p.shape.half, p.w / 2 + p.shape.half);
      const depth = garment.rib ? 2.4 : 1.7;
      collar(front, depth);
      collar(back, depth);
      tube([...neck(front), ...neck(back).slice(1, -1)], 0.55, rib, true);  // rounded lip
      if (garment.rib)  // thick band around the hem
        tube([...row(front, 0.3, front.w - 0.3, front.h), ...row(back, 0.3, back.w - 0.3, back.h)], 1.1, rib, true);
    }
    for (const p of PIECES.filter(p => p.shape.kind === "sleeve" && p.shape.long))
      tube(row(p, 0, p.w, p.h).slice(1), 0.9, rib, true);
    if (garment.id === "hoodie")
      for (const x of [-4, 4]) {  // drawstrings
        const cord = [27, 20, 12, 5].map(v => bodyPoint(front, front.w / 2 + x, 36.5 - v));
        tube(cord.map(([a, b, c], i) => [a + Math.sin(i * 2 + x) * 0.5, b, c + 0.9]), 0.35, white);
      }
    const pocket = PIECES.find(p => p.id === "pocket");
    if (pocket)  // stitched edge so the pocket stands out
      tube(pocket.polygon.flatMap(([u, v], i, all) => {
        const [a, b] = all[(i + 1) % all.length];
        return [0, 0.25, 0.5, 0.75].map(t => SHAPES.pocket(pocket, mix(u, a, t), mix(v, b, t)));
      }), 0.3, rib, true);
    const legsList = PIECES.filter(p => p.shape.kind === "leg");
    for (const p of legsList) tube(row(p, 0, p.w, 2.5).slice(1), 1.1, rib, true);

    hanger = new THREE.Group();
    if (front) {
      tube([[-11, 29.5, 0], [-6, 33, 0], [0, 35.5, 0], [6, 33, 0], [11, 29.5, 0]], 0.8, white, false, hanger)
        .scale.z = 0.25;
      tube([[0, 35.5, 0], [0, 43, 0], [2.8, 46, 0], [0, 49, 0], [-2.8, 47, 0]], 0.35, metal, false, hanger);
    } else {
      const y = legsList[0].h > 60 ? 38 : 25;
      tube([[-14, y, 0], [0, y + 4, 0], [14, y, 0]], 0.6, white, false, hanger);
      tube([[0, y + 4, 0], [0, y + 10, 0], [2.5, y + 13, 0], [0, y + 16, 0], [-2.5, y + 14, 0]], 0.35, metal, false, hanger);
    }
    hanger.visible = showHanger;
    shirt.add(hanger);
  }

  function build() {
    shirt.traverse(o => o.geometry?.dispose());
    for (const s of surfaces) { s.map.dispose(); s.material.dispose(); }
    shirt.clear();
    surfaces = PIECES.map(piece => {
      const canvas = document.createElement("canvas");
      canvas.width = piece.w * 18; canvas.height = piece.h * 18;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const material = new THREE.MeshStandardMaterial({ map, bumpMap: weave });
      const geometry = grid(piece);
      shirt.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, lining));
      return { piece, canvas, map, material };
    });
    trims();
    built = garment.id;
  }

  let dirty = true, goal = null;
  function repaint() {
    if (built !== garment.id) build();
    const d = store.design, m = CONFIG.materials[d.material] ?? CONFIG.materials.Cotton;
    for (const s of surfaces) {
      const g = s.canvas.getContext("2d");
      g.setTransform(18, 0, 0, 18, 0, 0);
      g.fillStyle = d.color; g.fillRect(0, 0, s.piece.w, s.piece.h);
      paintPiece(g, s.piece);
      s.map.needsUpdate = true;
      Object.assign(s.material, { roughness: m.roughness, metalness: m.metalness, bumpScale: m.weave });
    }
    rib.color.set(d.collar ?? d.color).multiplyScalar(d.collar ? 1 : 0.7);
    lining.color.set(d.color).multiplyScalar(0.45);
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
    light: k => { ambient.intensity = 1.5 * k; key.intensity = 1.7 * k; rim.intensity = 0.9 * k; },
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
