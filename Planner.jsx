import Calendar from "./Calendar";
import {db} from "./data";
import { Cook, History } from "./Cooking";
import { recentHistory, recordMeal } from "./planning";
import React, { useState, useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  ShoppingBasket,
  Trash2,
} from "lucide-react";
import {
  slots,
  sunday,
  day,
  dateKey,
  fetchWeek,
  calculate,
  saveMeal,
  suggestion,
  fillList,
} from "./planning";
import { label } from "./measures";
import "./planner.css";

function Modal({ title, close, children }) {
  return (
    <dialog
      className="planDialog"
      aria-label={title}
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <section>
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </section>
      {children}
    </dialog>
  );
}
function MealForm({ meal, recipes, commit, busy, close, error }) {
  const [recipe, set] = useState(
    meal.recipe_id ?? (meal.id ? "" : recipes[0]?.id || ""),
  );
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    commit({
      meal_date: f.date,
      slot: f.slot,
      recipe_id: recipe || null,
      title: recipe
        ? recipes.find((r) => r.id === recipe).title
        : f.title.trim(),
      batches: recipe ? Number(f.batches) : 1,
    });
  }
  return (
    <Modal title={meal.id ? "Edit meal" : "Plan a meal"} close={close}>
      <form onSubmit={submit}>
        <label>
          Date
          <input
            name="date"
            type="date"
            required
            defaultValue={meal.meal_date}
          />
        </label>
        <label>
          Meal
          <select name="slot" defaultValue={meal.slot || "Dinner"}>
            {slots.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Recipe
          <select value={recipe} onChange={(e) => set(e.target.value)}>
            <option value="">Leftovers or custom meal</option>
            {["Meals", "Sides", "Desserts"].map((c) => (
              <optgroup label={c} key={c}>
                {recipes
                  .filter((r) => (r.category || "Meals") === c)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        {recipe ? (
          <label>
            Recipe multiplier
            <input
              key="multiplier"
              name="batches"
              type="number"
              inputMode="decimal"
              min=".01"
              max="100"
              step="any"
              required
              defaultValue={meal.batches || 1}
            />
            <small>Use 0.5 for half a recipe or 2 for a double batch.</small>
          </label>
        ) : (
          <label>
            Meal name
            <input
              key="custom"
              name="title"
              placeholder="Leftovers"
              required
              pattern=".*[^ ].*"
              maxLength={200}
              defaultValue={meal.recipe_id ? "" : meal.title || "Leftovers"}
            />
            <small>Custom meals add no ingredients.</small>
          </label>
        )}
        {error}
        <section>
          {meal.id && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("Remove this meal from the plan?")) commit(null);
              }}
            >
              <Trash2 />
              Remove
            </button>
          )}
          <button className="green" disabled={busy}>
            Save meal
          </button>
        </section>
      </form>
    </Modal>
  );
}

function Shopping({ rows, commit, close, error, busy }) {
  const [mode, set] = useState("missing");
  const [edits, edit] = useState({});
  const choices = rows.map((r) => {
    const amount = suggestion(r, mode);
    return {
      ...r,
      amount,
      selected: amount > 0 && !r.manual && !r.unknown.length,
      ...edits[r.key],
    };
  });
  function patch(r, change) {
    edit({ ...edits, [r.key]: { ...edits[r.key], ...change } });
  }
  const selected = choices.filter((r) => r.selected);
  return (
    <Modal title="Weekly groceries" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commit(
            selected.map(
              ({ item_name, pantry_id, unit, category, amount, listed }) => ({
                item_name,
                pantry_id,
                unit,
                category,
                goal: Number((listed + Number(amount)).toPrecision(12)),
              }),
            ),
          );
        }}
      >
        <label>
          Include
          <select
            value={mode}
            onChange={(e) => {
              set(e.target.value);
              edit({});
            }}
          >
            <option value="missing">Missing ingredients only</option>
            <option value="all">All ingredients</option>
          </select>
        </label>
        <small>
          Both options count groceries already listed, including checked items
          awaiting transfer. Adjust any amount before adding.
        </small>
        {choices.some((r) => !r.pantry_id) && (
          <small>
            Unlinked ingredients use the recipe name and unit. Check your pantry
            before buying.
          </small>
        )}
        {!selected.length && (
          <p>No items selected. Review any items below that need a quantity.</p>
        )}
        {choices.map((r) => (
          <div className="planLine" key={r.key}>
            <label>
              <input
                type="checkbox"
                checked={r.selected}
                onChange={() => patch(r, { selected: !r.selected })}
              />
              {r.item_name}
            </label>
            <small>{[...r.sources].join(", ")}</small>
            <small>
              {r.status
                ? "Stock · " + r.status
                : "Need " +
                  (r.need || "—") +
                  " " +
                  label(r.unit) +
                  " · " +
                  (r.pantry_id ? "On hand " + r.onHand : "Unlinked")}{" "}
              · Listed {r.listed}
            </small>
            {r.manual && <small>Manual tracking · select to include</small>}
            {r.unknown.length > 0 && (
              <small className="planWarning">
                Enter total to add, including {r.unknown.join(", ")}
              </small>
            )}
            {r.selected && (
              <label>
                Add
                <input
                  aria-label={"Add " + r.item_name}
                  type="number"
                  min="0.000000001"
                  step="any"
                  required
                  value={r.amount || ""}
                  onChange={(e) => patch(r, { amount: e.target.value })}
                />
                {label(r.unit)}
              </label>
            )}
          </div>
        ))}
        <div className="planSubmit">
          {error}
          <button className="green" disabled={busy || !selected.length}>
            Add to groceries ({selected.length})
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default function Planner({ go }) {
  const today = dateKey(new Date());
  const [start, week] = useState(() => sunday(new Date()));
  const [data, show] = useState(null),
    [meal, edit] = useState(null),
    [review, preview] = useState(null);
  const [busy, B] = useState(false),
    [err, E] = useState(""),
    [notice, N] = useState("");
  const [cooking, cook] = useState(null),
    [history, log] = useState(null);
  const seq = useRef(0);
  const dates = Array.from({ length: 7 }, (_, i) => day(start, i));
  async function refresh() {
    const n = ++seq.current;
    const next = await fetchWeek(start);
    if (seq.current === n) show(next);
    return next;
  }
  useEffect(() => {
    function sync() {
      refresh().catch((e) => E(e.message));
    }
    sync();
    window.addEventListener("focus", sync);
    return () => {
      seq.current++;
      window.removeEventListener("focus", sync);
    };
  }, [start]);
  function move(next) {
    if (next !== start) {
      show(null);
      week(next);
      E("");
      N("");
    }
  }
  async function run(fn) {
    if (busy) return;
    B(true);
    E("");
    N("");
    try {
      await fn();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  function close() {
    if (!busy) {
      edit(null);
      preview(null);
      cook(null);
      log(null);
      E("");
    }
  }
  const error = err && <p role="alert">{err}</p>;
  const { states, book } = data ? calculate(data) : {};
  const fmt = (d) =>
    d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <main className="planner">
      <section className="heading">
        <h1>Meal planner</h1>
        <button onClick={() => move(sunday(new Date()))} disabled={busy}>
          This week
        </button>
      </section>
      {db && <Calendar />}
      <section className="weekPicker">
        <button
          aria-label="Previous week"
          disabled={busy}
          onClick={() => move(dateKey(day(start, -7)))}
        >
          <ChevronLeft />
        </button>
        <h2>
          {fmt(dates[0])} – {fmt(dates[6])}, {dates[6].getFullYear()}
        </h2>
        <button
          aria-label="Next week"
          disabled={busy}
          onClick={() => move(dateKey(day(start, 7)))}
        >
          <ChevronRight />
        </button>
      </section>
      {!meal && !review && !history && !cooking && error}
      {history && (
        <Modal title="Meal history" close={close}>
          <History
            entries={history}
            busy={busy}
            error={error}
            undo={(h) =>
              run(async () => {
                await recordMeal(null, null, null, h);
                log(null);
                N("Cooking undone. Pantry amounts restored.");
                await refresh();
              })
            }
          />
        </Modal>
      )}
      {cooking && (
        <Modal title="I made this" close={close}>
          <Cook
            {...cooking}
            error={error}
            busy={busy}
            commit={(batches, lines) =>
              run(async () => {
                await recordMeal(cooking.meal, batches, lines);
                cook(null);
                N("Meal recorded. Pantry items updated: " + lines.length + ".");
                await refresh();
              })
            }
          />
        </Modal>
      )}
      {!data && !err && <p>Loading meals…</p>}
      {data && (
        <>
          <article className="planDays">
            {dates.map((d) => {
              const key = dateKey(d),
                name = d.toLocaleDateString("en-US", { weekday: "long" });
              const entries = data.meals.filter((m) => m.meal_date === key);
              return (
                <div
                  key={key}
                  className={"planDay " + (key === today ? "today" : "")}
                >
                  <div className="dayName">
                    <b>{name}</b>
                    <small>
                      {fmt(d)}
                      {key === today ? " · Today" : ""}
                    </small>
                  </div>
                  <div className="dishes">
                    {entries.map((m) => (
                      <div key={m.id} className="mealActions">
                        <button
                          disabled={busy}
                          onClick={() => (m.cooked ? log([m.cooked]) : edit(m))}
                        >
                          <small>
                            {m.slot}
                            {m.batches !== 1 ? " · " + m.batches + "×" : ""}
                          </small>
                          <b>{book.get(m.recipe_id)?.title || m.title}</b>
                          {states.get(m.id) && (
                            <small
                              className={
                                m.cooked || states.get(m.id) === "Ready"
                                  ? "ready"
                                  : "checkMeal"
                              }
                            >
                              {states.get(m.id)}
                            </small>
                          )}
                        </button>
                        {!m.cooked && (
                          <button
                            className="made"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                const updated = await refresh();
                                const meal = updated.meals.find(
                                  (y) => y.id === m.id,
                                );
                                if (!meal || meal.cooked)
                                  throw Error("This meal has already changed.");
                                cook({
                                  meal,
                                  items: updated.items,
                                  recipe: updated.recipes.find(
                                    (r) => r.id === meal.recipe_id,
                                  ),
                                });
                              })
                            }
                          >
                            I made this
                          </button>
                        )}
                      </div>
                    ))}
                    {!entries.length && (
                      <button
                        disabled={busy}
                        onClick={() => edit({ meal_date: key })}
                      >
                        Add meal
                      </button>
                    )}
                  </div>
                  <button
                    className="dayAdd"
                    disabled={busy}
                    aria-label={"Add meal on " + name}
                    onClick={() => edit({ meal_date: key })}
                  >
                    <Plus />
                  </button>
                </div>
              );
            })}
          </article>
          <small>
            Stock is counted in meal order for this week. Planning never deducts
            inventory.
          </small>
          <section className="generate">
            <button
              className="green"
              disabled={
                busy || !data.meals.some((m) => m.recipe_id && !m.cooked)
              }
              onClick={() =>
                run(async () => {
                  const next = await refresh();
                  const { rows } = calculate(next);
                  if (!rows.length)
                    throw Error("No recipe ingredients in this week.");
                  preview(rows);
                })
              }
            >
              <ShoppingBasket />
              Generate grocery list
            </button>
            <button
              disabled={busy}
              onClick={() => run(async () => log(await recentHistory()))}
            >
              Meal history
            </button>
            <button onClick={() => go(0)}>View groceries</button>
          </section>
          {notice && <p role="status">{notice}</p>}
          {meal && (
            <MealForm
              {...{ meal, close, error, busy, recipes: data.recipes }}
              commit={(row) =>
                run(async () => {
                  await saveMeal(meal.id, row);
                  if (db) window.dispatchEvent(new Event("meal-saved"));
                  edit(null);
                  if (row && sunday(day(row.meal_date)) !== start)
                    move(sunday(day(row.meal_date)));
                  else await refresh();
                })
              }
            />
          )}
          {review && (
            <Shopping
              {...{ close, error, busy, rows: review }}
              commit={(lines) =>
                run(async () => {
                  const n = await fillList(lines);
                  preview(null);
                  N(
                    n
                      ? "Grocery items added or updated: " + n + "."
                      : "Your list already covers those items.",
                  );
                  await refresh();
                })
              }
            />
          )}
        </>
      )}
    </main>
  );
}
