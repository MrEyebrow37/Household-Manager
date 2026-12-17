import React, { useState } from "react";
import { Minus, Plus, ShoppingBasket } from "lucide-react";
import { categories, locations } from "./data";

export function Pantry({ rows, busy, edit, adjust, shop }) {
  const [target, pick] = useState(null);
  const [location, setLocation] = useState("");
  const [stock, setStock] = useState("");
  const groups = new Map(categories.map((c) => [c, []]));
  for (const row of rows) {
    if (location && row.location !== location) continue;
    if (stock && row.quantity > 0 !== (stock === "in")) continue;
    (groups.get(row.category) || groups.get("Other")).push(row);
  }
  return (
    <>
      <section className="stockFilters">
        <select
          aria-label="Storage location"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        >
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l} value={l}>
              {l[0].toUpperCase() + l.slice(1)}
            </option>
          ))}
        </select>
        <select
          aria-label="Stock status"
          value={stock}
          onChange={(e) => setStock(e.target.value)}
        >
          <option value="">All items</option>
          <option value="in">In stock</option>
          <option value="out">Out of stock</option>
        </select>
      </section>
      {![...groups.values()].some((g) => g.length) && (
        <p>No matching supplies.</p>
      )}
      {[...groups].map(
        ([category, items]) =>
          items.length > 0 && (
            <article className="stockGroup" key={category}>
              <h3>
                {category}
                <small>{items.length}</small>
              </h3>
              {items.map((x) => (
                <div className="stockRow" key={x.id}>
                  <button
                    className="stockName"
                    disabled={busy}
                    onClick={() => edit(x)}
                  >
                    <b>{x.name}</b>
                    <small>
                      {x.location}
                      {x.unit ? " · " + x.unit : ""}
                    </small>
                  </button>
                  <button
                    disabled={busy || !(x.quantity > 0)}
                    aria-label={"Decrease " + x.name}
                    onClick={() => adjust(x, -1)}
                  >
                    <Minus />
                  </button>
                  <button
                    className="stockCount"
                    title="Adjust quantity"
                    disabled={busy}
                    onClick={() => pick(x)}
                    aria-label={x.name + " quantity"}
                  >
                    {x.quantity ?? 0}
                  </button>
                  <button
                    disabled={busy}
                    aria-label={"Increase " + x.name}
                    onClick={() => adjust(x, 1)}
                  >
                    <Plus />
                  </button>
                  <button
                    disabled={busy}
                    aria-label={"Add " + x.name + " to groceries"}
                    title="Add to groceries"
                    onClick={() => shop(x)}
                  >
                    <ShoppingBasket />
                  </button>
                </div>
              ))}
            </article>
          ),
      )}
      {target && (
        <dialog
          aria-label="Adjust quantity"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => pick(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = e.currentTarget.elements.amount.valueAsNumber;
              const mode = e.nativeEvent.submitter?.value || "set";
              const total =
                mode === "set"
                  ? value
                  : Math.max(
                      0,
                      Number(
                        (
                          (target.quantity ?? 0) +
                          (mode === "add" ? value : -value)
                        ).toPrecision(14),
                      ),
                    );
              if (!Number.isFinite(total)) return;
              pick(null);
              if (total !== target.quantity) adjust(target, null, total);
            }}
          >
            <h2>{target.name}</h2>
            <p>
              On hand · {target.quantity ?? 0} {target.unit}
            </p>
            <label>
              Amount
              <input
                name="amount"
                autoFocus
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required
                placeholder="Enter quantity"
              />
            </label>
            <section className="stockActions">
              <button className="green" value="set">
                Set total
              </button>
              <button value="add">+ Add</button>
              <button value="subtract">− Subtract</button>
            </section>
            <button type="button" onClick={() => pick(null)}>
              Cancel
            </button>
          </form>
        </dialog>
      )}
    </>
  );
}
