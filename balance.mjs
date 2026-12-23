// Conversions retain 12 significant digits. Ignore only rounding noise.
export const round = (n) => Number(n.toPrecision(12));
export function sameAmount(a, b) {
  return Math.abs(a - b) <= 1e-11 * Math.max(Math.abs(a), Math.abs(b));
}
export function shortfall(need, available) {
  return need <= available || sameAmount(need, available)
    ? 0
    : round(need - available);
}
