import React, { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { label } from "./measures";

export function RecipeRow({ a, linked, busy, change, children }) {
  const [expanded, toggle] = useState(!a.item_name);
  const amount = Number(a.quantity);
  const step =
    /^(cups?|tbs|tbsp|tsp|teaspoons?|tablespoons?|lbs?|oz|fl oz|sticks?|gal|kg|l)$/i.test(
      a.unit?.trim(),
    ) || amount % 1 !== 0
      ? 0.25
      : 1;
  const special = !amount && !!a.unit;
  const move = (direction) => {
    if (special) {
      toggle(true);
      return;
    }
    if (!children) toggle(false);
    change({
      quantity: Number((amount + direction * step).toPrecision(12)),
      unit: a.unit || "",
    });
  };
  const stock = linked
    ? linked.tracking_mode === "status"
      ? linked.stock_level
      : linked.quantity + " " + label(linked.unit) + " on hand"
    : "No pantry link";
  return (
    <div className="recipePart">
      <div className="stockRow">
        <button
          type="button"
          className="stockName"
          aria-expanded={expanded}
          disabled={busy}
          onClick={() => toggle(!expanded)}
        >
          <b>{a.item_name || "New ingredient"}</b>
          <small>
            {linked && linked.name.toLowerCase() !== a.item_name.toLowerCase()
              ? linked.name + " · "
              : ""}
            {stock}
          </small>
        </button>
        <div className="stepper hand">
          <small>Recipe{amount && a.unit ? " · " + a.unit : ""}</small>
          <button
            type="button"
            disabled={busy || amount <= step}
            aria-label={"Decrease " + a.item_name}
            onClick={() => move(-1)}
          >
            <Minus />
          </button>
          <button
            type="button"
            disabled={busy}
            className="stockCount"
            aria-label={"Edit amount for " + a.item_name}
            onClick={() => toggle(!expanded)}
          >
            {a.quantity || a.unit || "—"}
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label={"Increase " + a.item_name}
            onClick={() => move(1)}
          >
            <Plus />
          </button>
        </div>
      </div>
      {children ? (
        <div hidden={!expanded}>{children}</div>
      ) : (
        expanded && (
          <form
            className="partAmount"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await change({
                  quantity: f.get("amount") ? Number(f.get("amount")) : null,
                  unit: f.get("unit").trim(),
                })
              )
                toggle(false);
            }}
          >
            <label>
              Amount
              <input
                name="amount"
                type="number"
                min=".000000001"
                step="any"
                defaultValue={a.quantity ?? ""}
                inputMode="decimal"
              />
            </label>
            <label>
              Unit
              <input name="unit" defaultValue={a.unit || ""} />
            </label>
            <button className="green" disabled={busy}>
              Save
            </button>
          </form>
        )
      )}
    </div>
  );
}
