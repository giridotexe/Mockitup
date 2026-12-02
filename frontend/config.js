// Change these to customise mockitup. Save, then refresh the browser.
export const CONFIG = {
  name: "mockitup",
  accent: "#8b6cf6",           // buttons and highlights
  defaultFabric: "#4a3f73",
  background: "#cfc8e6",       // 3D preview backdrop
  swatches: ["#f2efe8", "#ffffff", "#141416", "#27385c", "#586b45", "#942c2c",
             "#cdb591", "#9db4cc", "#e7a7b0", "#737378", "#4a3f73"],
  fonts: ["Permanent Marker", "Bebas Neue", "Pacifico", "Inter", "Arial", "Georgia"],
  materials: {   // lower roughness = shinier, bump = how deep the weave looks
    Cotton:   { texture: "cotton",   roughness: 0.93, metalness: 0,    bump: 0.5 },
    Jersey:   { texture: "knit",     roughness: 0.82, metalness: 0,    bump: 0.4 },
    Denim:    { texture: "denim",    roughness: 0.9,  metalness: 0,    bump: 1.1 },
    Fleece:   { texture: "fleece",   roughness: 1,    metalness: 0,    bump: 1.0 },
    Linen:    { texture: "linen",    roughness: 0.95, metalness: 0,    bump: 0.9 },
    Corduroy: { texture: "corduroy", roughness: 0.9,  metalness: 0,    bump: 2.0 },
    Satin:    { texture: "smooth",   roughness: 0.36, metalness: 0.15, bump: 0.05 },
  },
  denimColors: { Indigo: "#2b4570", "Mid blue": "#4a6d9c", "Light blue": "#8aa6c6", Black: "#25262b", Grey: "#6d727b", Ecru: "#d8cfba" },
  denimThread: "#d29a52",
  washes: { Raw: 0, Mid: 0.28, Light: 0.5 },   // strength of the faded areas
};
