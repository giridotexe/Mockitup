// Change these to customise mockitup. Save, then refresh the browser.
export const CONFIG = {
  name: "mockitup",
  accent: "#8b6cf6",           // buttons and highlights
  defaultFabric: "#4a3f73",
  background: "#cfc8e6",       // 3D preview backdrop
  swatches: ["#f2efe8", "#ffffff", "#141416", "#27385c", "#586b45", "#942c2c",
             "#cdb591", "#9db4cc", "#e7a7b0", "#737378", "#4a3f73"],
  fonts: ["Permanent Marker", "Bebas Neue", "Pacifico", "Inter", "Arial", "Georgia"],
  materials: {                 // lower roughness = shinier
    Cotton: { roughness: 0.95, metalness: 0.0, weave: 0.5 },
    Jersey: { roughness: 0.8,  metalness: 0.0, weave: 0.25 },
    Satin:  { roughness: 0.38, metalness: 0.12, weave: 0.05 },
  },
};
