/** Top-down drawings of dishes, built from the dish name. The dataset has no photos. */

type Shape = "ball" | "chunk" | "grain" | "strand" | "leaf" | "wedge" | "bun" | "disc" | "slab" | "roll" | "ring" | "fish" | "mound";
type Recipe = { on: "leaf" | "steel" | "bowl"; fill?: string; parts: [Shape, string, number][] };

const HERB = "#3f8f3a";
const RECIPES: [RegExp, Recipe][] = [
  [/dosa/i, { on: "leaf", parts: [["wedge", "#d98a2b", 1], ["disc", "#f4efe0", 1], ["disc", "#c8452a", 1]] }],
  [/idli/i, { on: "leaf", parts: [["ball", "#fbf8ee", 3], ["disc", "#c96a25", 1], ["leaf", HERB, 2]] }],
  [/medu vada/i, { on: "leaf", parts: [["ring", "#c17a2c", 3], ["disc", "#f4efe0", 1], ["leaf", HERB, 2]] }],
  [/upma|lemon rice/i, { on: "leaf", parts: [["mound", "#e3ad2a", 1], ["grain", "#fbe08a", 70], ["grain", "#8a4b1c", 9], ["leaf", HERB, 4]] }],
  [/khichdi/i, { on: "bowl", fill: "#e5b341", parts: [["grain", "#f6dd8d", 50], ["leaf", HERB, 4]] }],
  [/jeera rice/i, { on: "bowl", fill: "#efe7d2", parts: [["grain", "#ffffff", 60], ["grain", "#6b4a26", 14], ["leaf", HERB, 2]] }],
  [/egg biryani/i, { on: "bowl", fill: "#dc9a35", parts: [["grain", "#fbe3a6", 55], ["ball", "#fffdf5", 3], ["leaf", HERB, 4]] }],
  [/(chicken|mutton) biryani/i, { on: "bowl", fill: "#d58a2c", parts: [["grain", "#fbe3a6", 55], ["chunk", "#8f3f1c", 4], ["leaf", HERB, 4]] }],
  [/biryani/i, { on: "bowl", fill: "#dca23c", parts: [["grain", "#fdebbd", 55], ["chunk", "#fff4d6", 4], ["leaf", HERB, 5]] }],
  [/fried rice/i, { on: "bowl", fill: "#c9581f", parts: [["grain", "#f5c98a", 60], ["grain", "#d8301c", 12], ["leaf", HERB, 5]] }],
  [/noodles/i, { on: "bowl", fill: "#b9702a", parts: [["strand", "#f0c46c", 12], ["grain", "#d8301c", 8], ["leaf", HERB, 5]] }],
  [/manchurian/i, { on: "bowl", fill: "#6f2a14", parts: [["ball", "#9c4a1f", 6], ["leaf", HERB, 5]] }],
  [/kung pao|chilli paneer/i, { on: "bowl", fill: "#a92f18", parts: [["chunk", "#f3d9a0", 6], ["chunk", "#3f8f3a", 4], ["chunk", "#d8301c", 3]] }],
  [/grilled chicken/i, { on: "bowl", fill: "#6fa544", parts: [["leaf", "#b9d977", 9], ["slab", "#b9682a", 3], ["ball", "#d8301c", 2]] }],
  [/quinoa/i, { on: "bowl", fill: "#7fae4d", parts: [["grain", "#f2e3b3", 45], ["leaf", "#cfe39a", 7], ["ball", "#d8301c", 3]] }],
  [/sprouts/i, { on: "bowl", fill: "#a4b74e", parts: [["ball", "#6f8f2d", 14], ["chunk", "#d8301c", 4], ["leaf", HERB, 4]] }],
  [/salad/i, { on: "bowl", fill: "#6fa544", parts: [["leaf", "#b9d977", 9], ["chunk", "#f0b04f", 5], ["ball", "#d8301c", 3]] }],
  [/thali/i, { on: "steel", parts: [["disc", "#e5a52c", 2], ["disc", "#7c9a3a", 1], ["disc", "#fbf8ee", 1], ["leaf", HERB, 2]] }],
  [/fish fry/i, { on: "leaf", parts: [["fish", "#c2571d", 2], ["ball", "#f4d43c", 1], ["leaf", HERB, 3]] }],
  [/prawn/i, { on: "bowl", fill: "#cf5a22", parts: [["ring", "#f59a6b", 5], ["leaf", HERB, 4]] }],
  [/crab/i, { on: "bowl", fill: "#a83a17", parts: [["chunk", "#e2572b", 5], ["roll", "#e2572b", 2], ["leaf", HERB, 4]] }],
  [/gulab jamun/i, { on: "bowl", fill: "#c9812a", parts: [["ball", "#7a3313", 4], ["grain", "#8fb35a", 8]] }],
  [/rasmalai/i, { on: "bowl", fill: "#fbeec0", parts: [["ball", "#fffaf0", 3], ["grain", "#d99a1c", 10], ["grain", "#8fb35a", 10]] }],
  [/custard/i, { on: "bowl", fill: "#f7d774", parts: [["ball", "#c0223b", 5], ["chunk", "#fbf3d0", 4], ["ball", "#5a8f3c", 3]] }],
  [/brownie/i, { on: "steel", parts: [["slab", "#4a2314", 3], ["grain", "#8a5230", 12]] }],
  [/chikki/i, { on: "steel", parts: [["slab", "#c07a2a", 4], ["grain", "#f0cf8f", 24]] }],
  [/vada pav|dabeli/i, { on: "steel", parts: [["bun", "#d48f3f", 2], ["disc", "#4f8f35", 1], ["leaf", "#d8301c", 1]] }],
  [/pav bhaji/i, { on: "steel", parts: [["disc", "#c4431c", 2], ["bun", "#d48f3f", 2], ["leaf", HERB, 2]] }],
  [/pani puri/i, { on: "steel", parts: [["ball", "#d99b45", 6], ["disc", "#5c8a34", 1]] }],
  [/bhel/i, { on: "bowl", fill: "#d9a14b", parts: [["grain", "#fbeac4", 45], ["grain", "#d8301c", 12], ["leaf", HERB, 6]] }],
  [/roll/i, { on: "steel", parts: [["roll", "#dba24f", 2], ["leaf", HERB, 3], ["disc", "#5c8a34", 1]] }],
  [/paratha/i, { on: "steel", parts: [["ball", "#d9a659", 1], ["disc", "#fbf8ee", 1], ["grain", "#8a4b1c", 14]] }],
  [/bhature/i, { on: "steel", parts: [["disc", "#8a4a20", 2], ["bun", "#e6b461", 2], ["leaf", HERB, 2]] }],
  [/dal/i, { on: "bowl", fill: "#6b2f1a", parts: [["strand", "#f7e7c6", 2], ["leaf", HERB, 3]] }],
  [/paneer/i, { on: "bowl", fill: "#dc6a22", parts: [["chunk", "#fff1d2", 6], ["strand", "#f9d9a8", 1], ["leaf", HERB, 3]] }],
  [/chicken|rogan/i, { on: "bowl", fill: "#b8431a", parts: [["chunk", "#e08a4a", 5], ["strand", "#f9d9a8", 1], ["leaf", HERB, 3]] }],
];
const DEFAULT: Recipe = { on: "bowl", fill: "#d58a2c", parts: [["chunk", "#fbe3a6", 5], ["leaf", HERB, 4]] };

/** Deterministic, so a dish always looks the same, on the server and in the browser. */
function random(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9;
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
}

const BIG: Shape[] = ["ball", "chunk", "disc", "slab", "bun", "ring", "wedge", "roll", "fish"];

function Part({ shape, color, x, y, r, a }: { shape: Shape; color: string; x: number; y: number; r: number; a: number }) {
  const t = `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(0)})`;
  const edge = { stroke: "#00000026", strokeWidth: 1 };
  switch (shape) {
    case "mound": return <circle cx="60" cy="60" r="33" fill={color} {...edge} />;
    case "ball": return <g transform={t}><circle r={r} fill={color} {...edge} /><circle cx={-r * 0.3} cy={-r * 0.35} r={r * 0.25} fill="#ffffff66" /></g>;
    case "disc": return <g transform={t}><circle r={r} fill="#d9dee0" stroke="#aab3b6" /><circle r={r * 0.8} fill={color} /></g>;
    case "ring": return <circle transform={t} r={r * 0.72} fill="none" stroke={color} strokeWidth={r * 0.62} />;
    case "chunk": return <rect transform={t} x={-r * 0.7} y={-r * 0.7} width={r * 1.4} height={r * 1.4} rx={r * 0.3} fill={color} {...edge} />;
    case "slab": return <rect transform={t} x={-r} y={-r * 0.7} width={r * 2} height={r * 1.4} rx={2} fill={color} {...edge} />;
    case "bun": return <g transform={t}><rect x={-r} y={-r * 0.85} width={r * 2} height={r * 1.7} rx={r * 0.55} fill={color} {...edge} /><rect x={-r * 0.6} y={-r * 0.55} width={r * 0.9} height={r * 0.35} rx={r * 0.17} fill="#ffffff55" /></g>;
    case "wedge": return <g transform={`translate(${x} ${y})`}><path d="M-38 20 L30 -30 Q44 0 34 26 Z" fill={color} {...edge} /><path d="M-24 14 L26 -20 M-16 18 L32 0" stroke="#a85f14" strokeWidth="2" opacity=".6" /></g>;
    case "roll": return <rect transform={t} x={-r * 1.9} y={-r * 0.6} width={r * 3.8} height={r * 1.2} rx={r * 0.6} fill={color} {...edge} />;
    case "fish": return <g transform={t}><path d={`M${-r * 1.5} 0 Q0 ${-r} ${r * 1.1} 0 L${r * 1.8} ${-r * 0.6} L${r * 1.8} ${r * 0.6} L${r * 1.1} 0 Q0 ${r} ${-r * 1.5} 0Z`} fill={color} {...edge} /></g>;
    case "leaf": return <path transform={t} d="M-5 0 Q0 -4 5 0 Q0 4 -5 0Z" fill={color} />;
    case "grain": return <rect transform={t} x={-2.6} y={-1} width={5.2} height={2} rx={1} fill={color} />;
    case "strand": return <path transform={t} d="M-20 0 Q-10 -10 0 0 T20 0" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />;
  }
}

export function DishArt({ name, className = "" }: { name: string; className?: string }) {
  const recipe = RECIPES.find(([re]) => re.test(name))?.[1] ?? DEFAULT;
  const rnd = random(name.replace(/ \(.*/, ""));
  const big = recipe.parts.filter(([s]) => BIG.includes(s)).reduce((n, [, , k]) => n + k, 0);
  const radius = big <= 1 ? 26 : big <= 3 ? 15 : big <= 5 ? 12 : big <= 8 ? 10 : 7;
  const spin = rnd() * 360;
  let placed = 0;
  return (
    <svg viewBox="0 0 120 120" aria-hidden className={className}>
      <ellipse cx="60" cy="64" rx="54" ry="53" fill="#00000018" />
      {recipe.on === "leaf" && <><circle cx="60" cy="60" r="54" fill="#eef1ee" stroke="#c6cdc8" /><ellipse cx="60" cy="60" rx="50" ry="44" fill="#4f9a3d" /><path d="M10 60H110M30 60l12-34M50 60l10-40M72 60l10-37M30 60l12 34M50 60l10 40M72 60l10 37" stroke="#78b862" strokeWidth="1.4" fill="none" /></>}
      {recipe.on === "steel" && <><circle cx="60" cy="60" r="54" fill="#dfe4e5" stroke="#b3bcbe" /><circle cx="60" cy="60" r="46" fill="#eef1f1" stroke="#c9d0d1" /></>}
      {recipe.on === "bowl" && <><circle cx="60" cy="60" r="54" fill="#f7f4ec" stroke="#d6d0c0" /><circle cx="60" cy="60" r="44" fill={recipe.fill} /></>}
      {recipe.parts.flatMap(([shape, color, count], p) =>
        Array.from({ length: count }, (_, i) => {
          let x = 60, y = 60;
          if (BIG.includes(shape)) {
            // Large pieces share a circle, so they never pile up.
            const angle = ((spin + (360 / big) * placed++) * Math.PI) / 180;
            const d = big === 1 || shape === "wedge" ? 0 : big <= 8 ? 23 : i % 2 ? 28 : 13;
            x += Math.cos(angle) * d;
            y += Math.sin(angle) * d;
          } else {
            const angle = rnd() * Math.PI * 2;
            const d = Math.sqrt(rnd()) * (shape === "strand" ? 20 : recipe.on === "leaf" ? 30 : 36);
            x += Math.cos(angle) * d;
            y += Math.sin(angle) * d;
          }
          return <Part key={`${p}-${i}`} shape={shape} color={color} x={x} y={y} r={radius} a={BIG.includes(shape) ? rnd() * 40 - 20 : rnd() * 360} />;
        }),
      )}
    </svg>
  );
}

export const CUISINE_STYLE: Record<string, { dish: string; bg: string }> = {
  "South Indian": { dish: "Masala Dosa", bg: "bg-[#cfe6bd]" },
  Biryani: { dish: "Veg Dum Biryani", bg: "bg-[#ffd98a]" },
  "North Indian": { dish: "Paneer Butter Masala", bg: "bg-[#ffc9a3]" },
  Chinese: { dish: "Hakka Noodles", bg: "bg-[#f7b7a8]" },
  "Street Food": { dish: "Pani Puri", bg: "bg-[#ffe59a]" },
  Seafood: { dish: "Fish Fry", bg: "bg-[#b9dfe3]" },
  Healthy: { dish: "Quinoa Salad", bg: "bg-[#d5ecb0]" },
  Desserts: { dish: "Gulab Jamun", bg: "bg-[#f6c9d3]" },
};
