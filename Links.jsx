import React, { useState } from "react";
import { matchName, stockAmount, describe, grocery } from "./ingredientMath";
import { label } from "./measures";
export function LinkField({ items, name, field, initial }) {
  const [selection, set] = useState(initial || "");
  const found = matchName(items, name);
  return (
    <select
      name={field}
      aria-label={"Pantry match for " + (name || "ingredient")}
      value={selection}
      onChange={(e) => set(e.target.value)}
    >
      <option value="">
        Auto · {found ? describe(found) : "No unique match"}
      </option>
      <option value="none">Keep separate</option>
      {items.map((p) => (
        <option key={p.id} value={p.id}>
          {describe(p)}
        </option>
      ))}
    </select>
  );
}
export function resolve(items, name, selection) {
  if (!selection) return matchName(items, name);
  return items.find((x) => x.id === selection);
}
export function Review({ parts, items, save, recipe, busy, close, error }) {
  const lines = parts.map((a) => {
    const p = items.find((x) => x.id === a.pantry_id);
    const amount = p?.tracking_mode === "status" ? 1 : stockAmount(a, p);
    return { a, p, amount };
  });
  const [selected, set] = useState(
    lines.map(({ p, amount, a }) =>
      p
        ? p.tracking_mode !== "manual" &&
          (p.tracking_mode !== "status" || p.stock_level !== "good") &&
          amount != null
        : a.quantity > 0,
    ),
  );
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.target),
      merged = new Map();
    lines.forEach(({ a, p }, i) => {
      if (!selected[i]) return;
      const value = Number(data.get("qty" + i));
      const row = p
        ? grocery(p, value)
        : {
            item_name: a.item_name,
            quantity: value,
            unit: a.quantity == null ? "" : a.unit,
            category: "Other",
            is_checked: false,
          };
      const key = p?.id || JSON.stringify([row.item_name, row.unit]);
      if (merged.has(key))
        row.quantity = Number(
          (merged.get(key).quantity + value).toPrecision(12),
        );
      merged.set(key, { ...row, added_from_recipe: recipe.id });
    });
    if (merged.size) save([...merged.values()], null, 0);
  }
  return (
    <dialog
      className="review"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <form onSubmit={submit}>
        <section>
          <h2>Review groceries</h2>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </section>
        <small>
          Choose what to add. Quantities are in pantry units. Unlinked items
          keep their own names.
        </small>
        {lines.map(({ a, p, amount }, i) => (
          <div className="reviewRow" key={i}>
            <label>
              <input
                type="checkbox"
                checked={selected[i]}
                onChange={() => set(selected.map((v, j) => (j === i ? !v : v)))}
              />
              {[a.quantity, a.unit, a.item_name].filter(Boolean).join(" ")}
            </label>
            <small>
              {p
                ? p.name +
                  " · " +
                  (p.tracking_mode === "status"
                    ? p.stock_level
                    : p.quantity + " " + label(p.unit) + " on hand")
                : "Unlinked · edit recipe to match"}
            </small>
            {p && amount == null && (
              <small>Enter a shopping quantity to include this item.</small>
            )}
            {selected[i] && (
              <label className="reviewQty">
                <input
                  aria-label={"Buy " + a.item_name}
                  type="number"
                  min="0.000000001"
                  step="any"
                  required
                  name={"qty" + i}
                  defaultValue={p ? (amount ?? "") : (a.quantity ?? "")}
                />
                {label(p ? p.unit : a.quantity == null ? "" : a.unit)}
              </label>
            )}
          </div>
        ))}
        {error}
        <button className="green" disabled={busy || !selected.some(Boolean)}>
          Add selected to groceries
        </button>
      </form>
    </dialog>
  );
}
