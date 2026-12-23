import { db, check, load, ingredientCatalog, supplyKey } from "./data";
import { stockAmount } from "./ingredientMath";

export const slots = ["Breakfast", "Lunch", "Dinner", "Snack"];
export function dateKey(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function day(key, offset = 0) {
  const d = new Date(key + "T12:00:00");
  d.setDate(d.getDate() + offset);
  return d;
}
export const sunday = (d) => dateKey(day(dateKey(d), -d.getDay()));
const demoKey = "hearth-demo-meals";
const plans = () => JSON.parse(localStorage.getItem(demoKey) || "[]");
export async function fetchWeek(start) {
  const end = dateKey(day(start, 7));
  const [meals, recipes, items, groceries] = await Promise.all([
    db
      ? check(
          db
            .from("meal_plans")
            .select("*,cooking_history(*)")
            .gte("meal_date", start)
            .lt("meal_date", end)
            .order("created_at"),
        )
      : plans().filter((m) => m.meal_date >= start && m.meal_date < end),
    db
      ? check(
          db
            .from("recipes")
            .select(
              "id,title,category,recipe_ingredients(item_name,quantity,unit,pantry_id)",
            )
            .order("title"),
        )
      : load().then((a) => a[1]),
    ingredientCatalog(),
    db
      ? check(
          db
            .from("grocery_items")
            .select("item_name,quantity,unit,pantry_id,is_checked"),
        )
      : load().then((a) => a[0]),
  ]);
  const history = db ? [] : localHistory();
  for (const m of meals)
    m.cooked = (m.cooking_history || history).find(
      (h) => h.meal_id === m.id && !h.undone_at,
    );
  meals.sort(
    (a, b) =>
      a.meal_date.localeCompare(b.meal_date) ||
      slots.indexOf(a.slot) - slots.indexOf(b.slot),
  );
  return { meals, recipes, items, groceries };
}
export async function saveMeal(id, row) {
  if (db) {
    const t = db.from("meal_plans");
    return check(
      (id ? (row ? t.update(row) : t.delete()).eq("id", id) : t.insert(row))
        .select()
        .single(),
    );
  }
  const next = plans().filter((m) => m.id !== id);
  if (row) next.push({ ...row, id: id || crypto.randomUUID() });
  localStorage.setItem(demoKey, JSON.stringify(next));
}
const round = (n) => Number(n.toPrecision(12));
function matches(g, r) {
  return (
    ((r.pantry_id && r.pantry_id === g.pantry_id) ||
      (!g.pantry_id &&
        supplyKey(g.item_name, g.unit) === supplyKey(r.item_name, r.unit))) &&
    supplyKey("", g.unit) === supplyKey("", r.unit)
  );
}
export async function fillList(lines) {
  if (db) return check(db.rpc("fill_weekly_groceries", { lines }));
  const all = await load();
  let n = 0;
  for (const { goal, ...r } of lines) {
    const found = all[0].filter((g) => matches(g, r));
    const diff = round(goal - found.reduce((t, g) => t + g.quantity, 0));
    if (diff <= 0) continue;
    const open = found.find((g) => !g.is_checked);
    if (open) open.quantity += diff;
    else
      all[0].push({
        ...r,
        id: crypto.randomUUID(),
        quantity: diff,
        is_checked: false,
      });
    n++;
  }
  localStorage.setItem("hearth-local-v1", JSON.stringify(all));
  return n;
}
export function calculate({ meals, recipes, items, groceries }) {
  const pantry = new Map(items.map((p) => [p.id, p]));
  const book = new Map(recipes.map((r) => [r.id, r]));
  const needs = new Map(),
    states = new Map();
  for (const meal of meals) {
    if (meal.cooked) {
      states.set(meal.id, "Cooked");
      continue;
    }
    const recipe = book.get(meal.recipe_id);
    const parts = recipe?.recipe_ingredients || [];
    let review = false,
      missing = false;
    for (const a of parts) {
      const p = pantry.get(a.pantry_id);
      const status = p?.tracking_mode === "status";
      const amount = status ? 1 : p ? stockAmount(a, p) : a.quantity;
      const name = p?.name || a.item_name,
        unit = p?.unit ?? (a.quantity == null ? "" : a.unit || "");
      const key = p?.id || supplyKey(name, unit);
      if (!needs.has(key)) {
        const r = {
          key,
          item_name: name,
          unit,
          category: p?.category || "Other",
          pantry_id: p?.id || null,
          need: 0,
          onHand: status
            ? p.stock_level === "good"
              ? 1
              : 0
            : p?.quantity || 0,
          status: status ? p.stock_level : null,
          manual: p?.tracking_mode === "manual",
          unknown: [],
          sources: new Set(),
        };
        r.listed = round(
          groceries
            .filter((g) => matches(g, r))
            .reduce((t, g) => t + g.quantity, 0),
        );
        needs.set(key, r);
      }
      const r = needs.get(key);
      r.sources.add(recipe.title);
      if (!amount) {
        r.unknown.push(
          [a.quantity, a.unit, a.item_name, "×", meal.batches]
            .filter(Boolean)
            .join(" "),
        );
        review = true;
        continue;
      }
      r.need = status ? 1 : round(r.need + amount * meal.batches);
      if (!p || r.manual) review = true;
      else if (r.need > r.onHand) missing = true;
    }
    states.set(
      meal.id,
      !recipe
        ? ""
        : !parts.length
          ? "No ingredients"
          : missing
            ? "Short on stock"
            : review
              ? "Review"
              : "Ready",
    );
  }
  return { rows: [...needs.values()], states, book };
}
export function suggestion(r, mode) {
  const goal = round(Math.max(0, r.need - (mode === "all" ? 0 : r.onHand)));
  return round(Math.max(0, goal - r.listed));
}

const historyKey = "hearth-demo-cooking";
function localHistory() {
  return JSON.parse(localStorage.getItem(historyKey) || "[]");
}
export async function recentHistory() {
  return db
    ? check(
        db
          .from("cooking_history")
          .select("*")
          .order("cooked_at", { ascending: false })
          .limit(50),
      )
    : localHistory().slice(0, 50);
}
export async function recordMeal(meal, batches, deductions, undo) {
  if (db) {
    const t = db.from("cooking_history");
    return check(
      (undo
        ? t
            .update({ undone_at: new Date().toISOString() })
            .eq("id", undo.id)
            .is("undone_at", null)
        : t.insert({ meal_id: meal.id, batches, deductions })
      )
        .select()
        .single(),
    );
  }
  const log = localHistory();
  const all = await load();
  const now = new Date().toISOString();
  if (undo) {
    const old = log.find((h) => h.id === undo.id);
    if (!old || old.undone_at) throw Error("Already undone");
    old.undone_at = now;
  } else {
    if (log.some((h) => h.meal_id === meal.id && !h.undone_at))
      throw Error("Already cooked");
    log.unshift({
      id: crypto.randomUUID(),
      meal_id: meal.id,
      title: meal.title,
      slot: meal.slot,
      planned_date: meal.meal_date,
      cooked_at: now,
      batches,
      deductions,
    });
  }
  for (const d of undo ? undo.deductions : deductions) {
    const p = all[2].find((x) => x.id === d.id);
    if (
      !p ||
      p.unit !== d.unit ||
      (!undo && (p.quantity !== d.expected || p.quantity < d.amount))
    )
      throw Error("Check pantry stock");
    p.quantity = round(p.quantity + (undo ? d.amount : -d.amount));
    p.in_stock = p.quantity > 0;
  }
  localStorage.setItem("hearth-local-v1", JSON.stringify(all));
  localStorage.setItem(historyKey, JSON.stringify(log));
}
