import React, { useState } from "react";
import { label, measureNames, convert } from "./measures";

export function IngredientFields({ x }) {
  const [mode, change] = useState(x.tracking_mode || "quantity");
  const [unit, U] = useState(x.unit || "");
  const [amounts, set] = useState({
    quantity: x.quantity ?? 1,
    minimum_stock: x.minimum_stock ?? 0,
    package_size: x.package_size ?? 1,
  });
  const [density, G] = useState(x.grams_per_cup ?? "");
  function switchUnit(next) {
    if (!x.id) {
      U(next);
      return;
    }
    const ratio = convert(1, unit, {
      ...x,
      unit: next,
      grams_per_cup: density,
    });
    if (ratio === null) {
      if (
        +amounts.quantity > 0 &&
        !confirm(
          "These units have no known conversion. Enter a new quantity, package size and minimum in the new unit?",
        )
      )
        return;
      set({
        quantity: +amounts.quantity > 0 ? "" : 0,
        minimum_stock: 0,
        package_size: 1,
      });
    } else
      set(
        Object.fromEntries(
          Object.entries(amounts).map(([k, n]) => [
            k,
            n === "" ? "" : Number((n * ratio).toPrecision(10)),
          ]),
        ),
      );
    U(next);
  }
  function numeric(name, title) {
    return (
      <label>
        {title}
        <input
          type="number"
          name={name}
          step="any"
          min={name === "package_size" ? "0.00000001" : 0}
          required
          value={amounts[name]}
          onChange={(e) => set({ ...amounts, [name]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <div className="ingredientFields">
      <label>
        Tracking
        <select
          name="tracking_mode"
          value={mode}
          onChange={(e) => change(e.target.value)}
        >
          <option value="quantity">Quantity</option>
          <option value="status">Stock status</option>
          <option value="manual">Manual</option>
        </select>
      </label>
      {mode === "status" ? (
        <label>
          Stock level
          <select
            name="stock_level"
            defaultValue={x.stock_level || (x.quantity > 0 ? "good" : "out")}
          >
            <option value="good">Good</option>
            <option value="low">Low</option>
            <option value="out">Out</option>
          </select>
        </label>
      ) : null}
      {mode === "manual" && (
        <small>
          Track counts by hand. Exclude this item from recipe deductions.
        </small>
      )}
      {mode === "status" && (
        <small>Choose Good, Low or Out instead of measuring each use.</small>
      )}
      <div className="unitPair">
        {mode !== "status" ? (
          numeric("quantity", "On hand")
        ) : (
          <input type="hidden" name="quantity" value={amounts.quantity} />
        )}
        <label>
          Stock unit
          <select
            name="unit"
            disabled={mode === "status"}
            value={unit}
            onChange={(e) => switchUnit(e.target.value)}
          >
            {[
              ...new Set([
                ...measureNames,
                "stick",
                "bag",
                "box",
                "bottle",
                "can",
                "roll",
                "pack",
                "jar",
                "bunch",
                "slice",
                "clove",
                unit,
              ]),
            ].map((u) => (
              <option key={u} value={u}>
                {label(u)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {mode !== "status" && (
        <div className="unitPair">
          {numeric("package_size", "Per package")}
          {numeric("minimum_stock", "Low at or below")}
        </div>
      )}
      {mode !== "status" && (
        <small>
          Amounts use {label(unit)}. Tap the on-hand count to enter purchases by
          package.
        </small>
      )}
      {x.id && unit !== (x.unit || "") && (
        <small>
          Existing groceries keep their original units. Update those items
          separately to keep the To buy count matched.
        </small>
      )}
      <details>
        <summary>Conversions and recipe names</summary>
        <label>
          Grams per US cup
          <input
            type="number"
            name="grams_per_cup"
            value={density}
            onChange={(e) => G(e.target.value)}
            step="any"
            min="0.000001"
            placeholder="Optional"
          />
        </label>
        <small>
          Only set this for a known ingredient density. Clear it to disable
          weight-to-volume conversion.
        </small>
        <label>
          Other recipe names, one per line
          <textarea
            name="aliases"
            rows="3"
            defaultValue={(x.ingredient_aliases || []).join("\n")}
          />
        </label>
      </details>
    </div>
  );
}
