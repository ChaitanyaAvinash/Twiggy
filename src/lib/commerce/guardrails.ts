import type { Diet, Dish, User } from "./types";

/** Allergens the catalogue labels. Anything else can only be checked against the dish name. */
export const LABELLED_ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

const SYNONYMS: Record<string, string[]> = {
  peanuts: ["peanut"], groundnut: ["peanut"], groundnuts: ["peanut"], moongphali: ["peanut"],
  nut: ["peanut", "tree_nut"], nuts: ["peanut", "tree_nut"],
  tree_nuts: ["tree_nut"], treenut: ["tree_nut"], treenuts: ["tree_nut"], cashew: ["tree_nut"], cashews: ["tree_nut"],
  almond: ["tree_nut"], almonds: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  milk: ["dairy"], lactose: ["dairy"], cheese: ["dairy"], paneer: ["dairy"], ghee: ["dairy"], butter: ["dairy"],
  wheat: ["gluten"], maida: ["gluten"], soya: ["soy"], soybean: ["soy"], tofu: ["soy"], eggs: ["egg"],
  prawn: ["shellfish"], prawns: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], lobster: ["shellfish"],
  crustacean: ["shellfish"], seafood: ["shellfish", "fish"],
};

/** Second line of defence if a label is ever missing: the name itself gives it away. */
const NAME_HINTS: Record<string, RegExp> = {
  peanut: /peanut|groundnut/i,
  dairy: /paneer|butter|cheese|makhani|malai/i,
  egg: /\begg\b/i,
  shellfish: /prawn|shrimp|crab|lobster/i,
  soy: /\bsoya?\b|tofu/i,
};

export function normalizeAllergens(input: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of input) {
    const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/_(allergy|free)$/, "");
    if (key) for (const a of SYNONYMS[key] ?? [key]) out.add(a);
  }
  return [...out].sort();
}

export function unverifiableAllergens(allergens: readonly string[]): string[] {
  return allergens.filter((a) => !(LABELLED_ALLERGENS as readonly string[]).includes(a));
}

export function dietAllows(diet: Diet, dish: Pick<Dish, "veg_type" | "jain_friendly">): boolean {
  switch (diet) {
    case "nonveg": return true;
    case "eggetarian": return dish.veg_type !== "nonveg";
    case "veg": return dish.veg_type === "veg";
    case "jain": return dish.veg_type === "veg" && dish.jain_friendly;
  }
}

/** Every reason this user must not be served this dish. An empty list means it is safe. */
export function dishConflicts(
  dish: Dish,
  user: Pick<User, "diet" | "allergens">,
  avoid: readonly string[] = [],
): string[] {
  const reasons: string[] = [];
  if (!dietAllows(user.diet, dish)) reasons.push(`not suitable for a ${user.diet} diet`);
  const labels = normalizeAllergens(dish.allergens);
  for (const a of new Set([...normalizeAllergens(user.allergens), ...normalizeAllergens(avoid)])) {
    const hint = NAME_HINTS[a] ?? new RegExp(a.replace(/[^a-z0-9]+/g, ".?") || "$^", "i");
    if (labels.includes(a) || hint.test(dish.name)) reasons.push(`contains ${a}`);
  }
  return reasons;
}

/** Names come from restaurants too, so they are reduced to a short, plain label. */
export function safeLabel(text: string): string {
  return text.replace(/[^\p{L}\p{N} &'().,/-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}
