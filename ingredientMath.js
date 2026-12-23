import { convert, label } from "./measures";
const norm = (v) => (v || "").trim().toLowerCase();
const units = {
  each: "",
  individual: "",
  dozens: "dozen",
  eggs: "",
  lbs: "lb",
  pounds: "lb",
  pound: "lb",
  ounces: "oz",
  ounce: "oz",
  grams: "g",
  kilograms: "kg",
  liters: "L",
  liter: "L",
  l: "L",
  gallons: "gal",
  gallon: "gal",
  cups: "cup",
  tablespoons: "tbsp",
  tablespoon: "tbsp",
  tbs: "tbsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  sticks: "stick",
  packages: "package",
  cans: "can",
  bags: "bag",
  cloves: "clove",
  slices: "slice",
  quarts: "qt",
  pints: "pt",
  "fluid ounces": "fl oz",
};
export function matchName(items, name) {
  if (!norm(name)) return null;
  const found = items.filter((x) =>
    [x.name, ...(x.ingredient_aliases || [])].some(
      (v) => norm(v) === norm(name),
    ),
  );
  return found.length === 1 ? found[0] : null;
}
export function stockAmount(a, p) {
  if (!p || !(a.quantity > 0)) return null;
  const raw = norm(a.unit).replace(/\.$/, "");
  const u = Object.hasOwn(units, raw) ? units[raw] : raw;
  const size = raw.match(/^\((\d+(?:\.\d+)?)-ounce\)$/);
  if (size) return convert(Number(size[1]) * a.quantity, "oz", p);
  if (raw === norm(p.unit)) return Number(a.quantity);
  const amount = convert(+a.quantity, u, p);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}
export function describe(p) {
  return p.name + " · " + label(p.unit) + " · " + p.location;
}
export function grocery(p, quantity) {
  return {
    item_name: p.name,
    unit: p.unit || "",
    quantity,
    category: p.category || "Other",
    pantry_id: p.id,
    is_checked: false,
  };
}
