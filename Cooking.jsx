import React, { useState } from "react";
import { stockAmount } from "./ingredientMath";
import { label } from "./measures";

import { round as fmt, sameAmount } from "./balance.mjs";
export function Cook({ meal, recipe, items, busy, commit, error }) {
  const [factor, setFactor] = useState(meal.batches);
  const [changes, set] = useState({});
  const parts = recipe?.recipe_ingredients || [];
  const options = new Set(
    items.filter((p) => !p.tracking_mode || p.tracking_mode === "quantity"),
  );
  const rows = parts.map((a, i) => {
    const change = changes[i] || {};
    const p = items.find((x) => x.id === (change.id ?? a.pantry_id));
    const can = p && (!p.tracking_mode || p.tracking_mode === "quantity");
    const amount = can ? stockAmount(a, p) : null;
    const used = change.used ?? (amount ? fmt(amount * factor) : "");
    return {
      a,
      p,
      can,
      used,
      include: can && (change.include ?? (amount != null && p.quantity > 0)),
    };
  });
  function patch(i, x) {
    set({ ...changes, [i]: { ...changes[i], ...x } });
  }
  const totals = new Map();
  for (const { p, include, used } of rows) {
    if (!include) continue;
    const amount = fmt((totals.get(p.id)?.amount || 0) + Number(used));
    totals.set(p.id, {
      id: p.id,
      name: p.name,
      amount,
      expected: p.quantity,
      unit: p.unit,
    });
  }
  const lines = [...totals.values()];
  for (const line of lines)
    if (sameAmount(line.amount, line.expected)) line.amount = line.expected;
  const short = lines.some((d) => d.amount > d.expected);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!short) commit(Number(factor), lines);
      }}
    >
      <h3>{recipe?.title || meal.title}</h3>
      {recipe && (
        <label>
          Recipe multiplier
          <input
            type="number"
            min=".01"
            max="100"
            step="any"
            required
            value={factor}
            onChange={(e) => setFactor(e.target.value)}
          />
        </label>
      )}
      <small>
        Only checked quantities are deducted. You can change the amount or
        choose a substitute. Typed amounts stay fixed when changing the
        multiplier.
      </small>
      {rows.map(({ a, p, can, used, include }, i) => (
        <div key={i} className="planLine">
          <label>
            <input
              type="checkbox"
              disabled={!can}
              checked={!!include}
              onChange={(e) => patch(i, { include: e.target.checked })}
            />
            {a.item_name}
          </label>
          <small>
            {[a.quantity, a.unit].filter(Boolean).join(" ")}{" "}
            {p
              ? can
                ? p.name + " · " + p.quantity + " " + label(p.unit) + " on hand"
                : p.name +
                  " · " +
                  (p.tracking_mode === "status" ? p.stock_level : "manual") +
                  " · skipped"
              : "No pantry match · skipped"}
          </small>
          {include && (
            <label>
              Used
              <input
                aria-label={"Used " + a.item_name}
                type="number"
                required
                min="0.000000001"
                step="any"
                value={used}
                onChange={(e) => patch(i, { used: e.target.value })}
              />
              {label(p.unit)}
            </label>
          )}
          <details>
            <summary>Change pantry item</summary>
            <select
              aria-label={"Substitute for " + a.item_name}
              value={p?.id || ""}
              onChange={(e) =>
                patch(i, { id: e.target.value, used: undefined, include: true })
              }
            >
              <option value="">Skip ingredient</option>
              {items
                .filter((x) => x.id === a.pantry_id || options.has(x))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {label(x.unit)}
                  </option>
                ))}
            </select>
          </details>
        </div>
      ))}
      <h3>Pantry changes</h3>
      {!lines.length && (
        <small>This will record the meal without changing stock.</small>
      )}
      {lines.map((d) => (
        <small
          className={d.amount > d.expected ? "planWarning" : ""}
          key={d.id}
        >
          {d.name} · {d.expected} − {d.amount} → {fmt(d.expected - d.amount)}{" "}
          {label(d.unit)}
        </small>
      ))}
      {short && (
        <p role="alert">
          Not enough stock. Reduce the amount or uncheck the ingredient.
        </p>
      )}
      <div className="planSubmit">
        {error}
        <button disabled={short || busy} className="green">
          {lines.length ? "Confirm and deduct" : "Record without deductions"}
        </button>
      </div>
    </form>
  );
}

export function History({ entries, undo, busy, error }) {
  return (
    <>
      {error}
      {!entries.length && <p>No meals recorded yet.</p>}
      {entries.map((h) => (
        <div className="planLine" key={h.id}>
          <b>
            {h.title} · {h.batches}×
          </b>
          <small>
            {new Date(h.cooked_at).toLocaleString()} · {h.slot}
          </small>
          {h.deductions.map((d) => (
            <small key={d.id}>
              {d.name} · {d.amount} {label(d.unit)}
            </small>
          ))}
          {!h.deductions.length && <small>No pantry deductions</small>}
          {h.undone_at ? (
            <small>Undone</small>
          ) : (
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    "Undo cooking and restore the amounts listed for " +
                      h.title +
                      "?",
                  )
                )
                  undo(h);
              }}
            >
              Undo cooking
            </button>
          )}
        </div>
      ))}
    </>
  );
}
