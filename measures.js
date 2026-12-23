// US customary measures. Keep mass and volume separate unless a food has a known density.
const cup = 236.5882365;
const measures = {
  "": ["count", 1],
  dozen: ["count", 12],
  g: ["mass", 1],
  kg: ["mass", 1000],
  oz: ["mass", 28.349523125],
  lb: ["mass", 453.59237],
  ml: ["volume", 1],
  L: ["volume", 1000],
  tsp: ["volume", cup / 48],
  tbsp: ["volume", cup / 16],
  "fl oz": ["volume", cup / 8],
  cup: ["volume", cup],
  pt: ["volume", cup * 2],
  qt: ["volume", cup * 4],
  gal: ["volume", cup * 16],
};
export const measureNames = Object.keys(measures);
export const label = (u) => u || "each";
function factor(u, x) {
  if (u === "stick" && x.name?.trim().toLowerCase() === "butter")
    return ["mass", 113.3980925];
  return Object.hasOwn(measures, u) ? measures[u] : [u, 1];
}
export function convert(value, from, x) {
  const to = x.unit || "";
  if (from === "package")
    return Number((value * x.package_size).toPrecision(12));
  const [a, f] = factor(from, x),
    [b, t] = factor(to, x);
  let n = (value * f) / t;
  if (a !== b) {
    const density = x.grams_per_cup;
    if (!(density > 0)) return null;
    if (a === "volume" && b === "mass") n *= density / cup;
    else if (a === "mass" && b === "volume") n *= cup / density;
    else return null;
  }
  return Number(n.toPrecision(12));
}
export function choices(x) {
  return [
    ...new Set([
      x.unit || "",
      ...measureNames,
      ...(x.name?.trim().toLowerCase() === "butter" ? ["stick"] : []),
    ]),
  ].filter((u) => convert(1, u, x) !== null);
}
