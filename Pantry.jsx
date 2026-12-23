import { choices, convert, label } from "./measures";
import React, { useState, useRef, useEffect } from "react";
import { Minus, Plus, Star } from "lucide-react";
import {
  categories,
  locations,
  db,
  supplyKey,
  toBuyTotals,
  changeToBuy,
} from "./data";

function levelOf(x) {
  return x.tracking_mode === "status"
    ? x.stock_level
    : !x.quantity
      ? "out"
      : x.quantity <= x.minimum_stock
        ? "low"
        : "good";
}
export function Pantry({ rows, busy, edit, adjust, changeLevel, toggleStar }) {
  const [totals, setTotals] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  useEffect(() => {
    let timer;
    async function refresh() {
      const v = ++version.current;
      try {
        const next = await toBuyTotals();
        if (v === version.current) {
          setTotals(next);
          setError("");
        }
      } catch (e) {
        if (v === version.current) setError(e.message);
      }
    }
    refresh();
    const channel = db
      ?.channel("pantry-shopping")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "grocery_items" },
        () => {
          clearTimeout(timer);
          timer = setTimeout(refresh, 200);
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });
    window.addEventListener("focus", refresh);
    return () => {
      ++version.current;
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      if (channel) db.removeChannel(channel);
    };
  }, []);
  async function buy(x, delta) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const n = await changeToBuy(x, delta);
      ++version.current;
      setTotals((t) => new Map(t).set(supplyKey(x.name, x.unit), n));
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const [target, pick] = useState(null);
  const [location, setLocation] = useState("");
  const [stock, setStock] = useState("");
  const groups = new Map(["Favorites", ...categories].map((c) => [c, []]));
  for (const row of rows) {
    if (location && row.location !== location) continue;
    const level = levelOf(row);
    if (
      (stock === "in" && level === "out") ||
      (stock === "out" && level !== "out") ||
      (stock === "low" && level !== "low")
    )
      continue;
    (
      groups.get(row.favorite ? "Favorites" : row.category) ||
      groups.get("Other")
    ).push(row);
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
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
          <option value="low">Low stock</option>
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
              {items.map((x) => {
                const count = totals?.get(supplyKey(x.name, x.unit)) ?? 0;
                return (
                  <div className="stockRow" key={x.id}>
                    <button
                      className="stockStar"
                      aria-label={
                        "Favorite " + x.name + (x.unit ? " " + x.unit : "")
                      }
                      title={
                        x.favorite
                          ? "Remove from favorites"
                          : "Add to favorites"
                      }
                      aria-pressed={!!x.favorite}
                      disabled={busy}
                      onClick={() => toggleStar(x)}
                    >
                      <Star fill={x.favorite ? "currentColor" : "none"} />
                    </button>
                    <button
                      className="stockName"
                      disabled={busy}
                      onClick={() => edit(x)}
                    >
                      <b>{x.name}</b>
                      <small className={levelOf(x)}>
                        {x.location}
                        {x.unit ? " · " + x.unit : ""}
                        {levelOf(x) === "low" && x.tracking_mode !== "status"
                          ? " · Low"
                          : ""}
                      </small>
                    </button>
                    <div
                      className={
                        "stepper hand " +
                        (x.tracking_mode === "status" ? levelOf(x) : "")
                      }
                      role="group"
                      aria-label={"On hand " + x.name}
                    >
                      <small>On hand</small>{" "}
                      {x.tracking_mode === "status" ? (
                        <select
                          className="stockLevel"
                          disabled={busy}
                          aria-label={"Status of " + x.name}
                          value={x.stock_level}
                          onChange={(e) => changeLevel(x, e.target.value)}
                        >
                          <option value="good">Good</option>
                          <option value="low">Low</option>
                          <option value="out">Out</option>
                        </select>
                      ) : (
                        <>
                          {" "}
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
                        </>
                      )}{" "}
                    </div>
                    <div
                      className="stepper buy"
                      role="group"
                      aria-label={"To buy " + x.name}
                    >
                      <small>To buy</small>
                      <button
                        disabled={pending || busy || !totals || count <= 0}
                        aria-label={"Decrease groceries " + x.name}
                        onClick={() => buy(x, -1)}
                      >
                        <Minus />
                      </button>
                      <output aria-label={x.name + " to buy"}>
                        {totals ? count : "…"}
                      </output>
                      <button
                        disabled={pending || busy || !totals}
                        aria-label={"Increase groceries " + x.name}
                        onClick={() => buy(x, 1)}
                      >
                        <Plus />
                      </button>
                    </div>
                  </div>
                );
              })}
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
              const value = convert(
                e.currentTarget.elements.amount.valueAsNumber,
                e.currentTarget.elements.measure.value,
                target,
              );
              if (value === null) return;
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
              On hand · {target.quantity ?? 0} {label(target.unit)}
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
            <label>
              Unit
              <select name="measure" defaultValue={target.unit || ""}>
                {choices(target).map((u) => (
                  <option key={u} value={u}>
                    {label(u)}
                  </option>
                ))}
                {target.package_size > 0 && (
                  <option value="package">
                    Packages ({target.package_size} {label(target.unit)})
                  </option>
                )}
              </select>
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
