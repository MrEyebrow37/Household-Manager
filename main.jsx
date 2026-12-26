import { Household } from "./Household";
import { RecipeRow } from "./RecipeRow";
import { updatePart } from "./data";
import Planner from "./Planner";
import { CalendarDays } from "lucide-react";
import { ingredientCatalog } from "./data";
import { LinkField, resolve } from "./Links";
import { stockAmount, grocery } from "./ingredientMath";
import { label } from "./measures";
import { IngredientFields } from "./IngredientFields";
import PageNav from "./PageNav";
import { favoriteItems } from "./data";
import { Pantry } from "./Pantry";
import { adjustStock, stockChecked } from "./data";
import { Recipes, sections } from "./Recipes";
import { useBulk } from "./Bulk";
import { deleteGroceries } from "./data";
import Notes from "./Notes";
import { PasskeyLogin, Security, Session } from "./Passkeys";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  ShoppingBasket,
  BookOpen,
  Refrigerator,
  NotebookPen,
  Plus,
  Minus,
  Check,
  Leaf,
  Soup,
  CakeSlice,
  Snowflake,
  CupSoda,
  BottleWine,
  ScrollText,
  SprayCan,
  Pill,
  SoapDispenserDroplet,
  Milk,
  Croissant,
  Fish,
  Package,
  ShoppingBag,
  LogOut,
  X,
  Trash2,
  Zap,
} from "lucide-react";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/fraunces/latin-500.css";
import "./style.css";
import bag from "./bag.svg";
import { db, check, load, write, categories, locations, item } from "./data";
const names = ["Groceries", "Recipes", "Pantry", "Notes", "Meal planner"],
  icons = [ShoppingBasket, BookOpen, Refrigerator, NotebookPen, CalendarDays],
  types = ["item", "recipe", "supply", "note"];
const brand = (
  <strong>
    <House size={27} /> Hearth
  </strong>
);
function App() {
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    function tick() {
      const until = Number(localStorage.getItem("hearth-email-retry") || 0);
      setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  function cooldown() {
    localStorage.setItem("hearth-email-retry", String(Date.now() + 60000));
    setRemaining(60);
  }
  const [user, U] = useState(db ? null : { id: "demo" }),
    [msg, M] = useState("");
  useEffect(() => {
    if (db) {
      const { data } = db.auth.onAuthStateChange((_, s) => {
        if (!s) return U(null);
        const payload = s.access_token
          .split(".")[1]
          .replace(/-/g, "+")
          .replace(/_/g, "/");
        U({
          ...s.user,
          activityId: JSON.parse(atob(payload)).session_id || s.user.id,
        });
      });
      return () => data.subscription.unsubscribe();
    }
  }, []);
  if (user)
    return db ? (
      <Session user={user} key={user.activityId}>
        <Household>
          <Home user={user} />
        </Household>
      </Session>
    ) : (
      <Home user={user} />
    );
  return (
    <main className="login">
      {brand}
      <img src={bag} />
      <h1>Welcome home</h1>
      <PasskeyLogin />
      <p>Or use your household email.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (sending || remaining) return;
          setSending(true);
          M("Sending…");
          try {
            await check(
              db.auth.signInWithOtp({
                email: e.currentTarget.elements.email.value
                  .trim()
                  .toLowerCase(),
                options: {
                  emailRedirectTo: location.origin + location.pathname,
                },
              }),
            );
            cooldown();
            M(
              "Check your inbox and spam folder. Open the newest link in this browser.",
            );
          } catch (err) {
            if (
              err.status === 429 ||
              err.code === "over_email_send_rate_limit"
            ) {
              cooldown();
              M(
                err.code === "over_request_rate_limit"
                  ? "Too many requests. Wait a few minutes before trying again."
                  : "The sign-in email limit has been reached. Wait up to an hour before requesting another link, or use a passkey you already set up.",
              );
            } else if (err.code === "email_address_not_authorized") {
              M(
                "The email provider blocked delivery. Ask the household administrator to check email delivery settings.",
              );
            } else if (!navigator.onLine || err.status === 0) {
              M(
                "Couldn’t reach the sign-in service. Check your connection and retry.",
              );
            } else
              M(
                "Could not send a link. Check the address or contact your household administrator.",
              );
          } finally {
            setSending(false);
          }
        }}
      >
        <input name="email" required type="email" placeholder="Email address" />
        <button disabled={sending || remaining > 0} className="green">
          {sending
            ? "Sending…"
            : remaining
              ? "Please wait " + remaining + "s"
              : "Email me a sign-in link"}
        </button>
      </form>
      <div role="status">{msg}</div>
    </main>
  );
}
function Home({ user }) {
  const [p, P] = useState(
      /\b(planner|calendar)=/.test(location.search) ? 4 : 0,
    ),
    [data, D] = useState([[], [], [], []]),
    [edit, E] = useState(null),
    [err, R] = useState(""),
    [busy, B] = useState(false),
    [filter, F] = useState("All"),
    [query, Q] = useState("");
  const [folder, setFolder] = useState("");
  const [catalog, C] = useState(null);
  const needsCatalog = p === 1 || (p === 0 && !!edit);
  useEffect(() => {
    if (!needsCatalog) {
      C(null);
      return;
    }
    let active = true;
    const sync = () =>
      ingredientCatalog()
        .then((items) => {
          if (active) C(items);
        })
        .catch((e) => {
          if (active) R(e.message);
        });
    sync();
    window.addEventListener("focus", sync);
    return () => {
      active = false;
      window.removeEventListener("focus", sync);
    };
  }, [needsCatalog]);
  const [stars, setStars] = useState([]);
  useEffect(() => {
    if (p !== 0) return;
    let request = 0;
    async function sync() {
      const id = ++request;
      try {
        const rows = await favoriteItems();
        if (id === request) setStars(rows);
      } catch (e) {
        if (id === request) R(e.message);
      }
    }
    sync();
    window.addEventListener("focus", sync);
    return () => {
      request++;
      window.removeEventListener("focus", sync);
    };
  }, [p]);
  const version = useRef(0);
  const currentPage = useRef(p);
  currentPage.current = p;
  async function refresh() {
    if (p === 4 || currentPage.current !== p) return;
    const v = ++version.current;
    try {
      const next = await load(p);
      if (p === 1)
        for (const r of next[1])
          r.recipe_ingredients.sort((a, b) => a.position - b.position);
      if (v === version.current) D(next);
    } catch (e) {
      R(e.message);
    }
  }
  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    let timer;
    const chan =
      p !== 0
        ? null
        : db
            ?.channel("shopping")
            .on(
              "postgres_changes",
              { event: "*", schema: "public", table: "grocery_items" },
              () => {
                clearTimeout(timer);
                timer = setTimeout(refresh, 250);
              },
            )
            .subscribe((status) => {
              if (status === "SUBSCRIBED") refresh();
            });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      if (chan) db.removeChannel(chan);
    };
  }, [p]);
  const [notice, notify] = useState("");
  async function checkout() {
    const ids = data[0].filter((x) => x.is_checked).map((x) => x.id);
    if (
      busy ||
      !ids.length ||
      !confirm(
        "Move all " +
          ids.length +
          " checked grocery items to the pantry and remove them from groceries? This includes items hidden by filters.",
      )
    )
      return;
    B(true);
    R("");
    notify("");
    try {
      const n = await stockChecked(ids);
      notify(
        n === 1
          ? "Moved 1 item to the pantry."
          : "Moved " + n + " items to the pantry.",
      );
      Q("");
      F("All");
    } catch (e) {
      R(e.message);
    } finally {
      await refresh();
      B(false);
    }
  }
  async function adjust(x, delta, total) {
    if (busy) return;
    B(true);
    R("");
    try {
      const row = await adjustStock(x.id, delta, total, x.quantity);
      if (currentPage.current === 2) {
        ++version.current;
        D((prev) =>
          prev.map((items, i) =>
            i === 2 ? items.map((y) => (y.id === row.id ? row : y)) : items,
          ),
        );
      }
    } catch (e) {
      R(e.message);
      await refresh();
    } finally {
      B(false);
    }
  }
  function go(i) {
    notify("");
    P(i);
    F("All");
    Q("");
    E(null);
    R("");
    setFolder("");
    if (i === p) refresh();
  }
  async function changePart(recipe, index, patch) {
    if (busy) return false;
    B(true);
    R("");
    try {
      await updatePart(recipe, index, patch);
      if (currentPage.current === 1) {
        ++version.current;
        D((prev) =>
          prev.map((items, i) =>
            i === 1
              ? items.map((r) =>
                  r.id !== recipe.id
                    ? r
                    : {
                        ...r,
                        recipe_ingredients: r.recipe_ingredients.map((a, j) =>
                          j === index ? { ...a, ...patch } : a,
                        ),
                      },
                )
              : items,
          ),
        );
      }
      return true;
    } catch (e) {
      R(e.message);
      await refresh();
      return false;
    } finally {
      B(false);
    }
  }
  async function adjustGrocery(x, delta) {
    if (busy) return;
    const quantity = Number(((x.quantity ?? 1) + delta).toPrecision(12));
    if (quantity <= 0) return;
    B(true);
    R("");
    try {
      await write(0, x.id, { quantity }, x);
    } catch (e) {
      R(e.message);
    } finally {
      await refresh();
      B(false);
    }
  }
  async function save(x, id = edit?.id, page = p) {
    if (busy) return;
    B(true);
    R("");
    try {
      await write(page, id, x);
      if (page === 1) setFolder(x?.category || folder);
      if (page === 0 && !id) {
        Q("");
        F("To buy");
      }
      E(null);
      if (page !== p) go(page);
      else await refresh();
    } catch (e) {
      R(e.message);
    } finally {
      B(false);
    }
  }
  const list = p === 4 ? [] : data[p],
    done = list.filter((x) => x.is_checked).length;
  const matched =
    p === 2
      ? list.filter((x) => x.name.toLowerCase().includes(query.toLowerCase()))
      : [];
  const groceryMatches = list.filter(
    (x) =>
      x.item_name?.toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === "All" || x.is_checked === (filter === "Checked")),
  );
  const bulk = useBulk(
    groceryMatches,
    JSON.stringify([p, filter, query]),
    busy,
    async (rows) => {
      B(true);
      R("");
      try {
        await deleteGroceries(rows);
      } catch (e) {
        R(e.message);
      } finally {
        await refresh();
        B(false);
      }
    },
  );
  const error = err && <p role="alert">{err}</p>;
  return (
    <>
      <header>
        <div>
          {brand}
          <PageNav
            key={user.id}
            userId={user.id}
            names={names}
            icons={icons}
            current={p}
            go={go}
          />
          {db && <Security user={user} />}
          {db ? (
            <button
              aria-label="Sign out"
              title={"Sign out of " + user.email}
              onClick={async () => {
                const { error } = await db.auth.signOut();
                if (!error)
                  localStorage.removeItem("hearth-activity-" + user.activityId);
                else
                  alert("Could not sign out. Check your connection and retry.");
              }}
            >
              <LogOut /> Sign out
            </button>
          ) : (
            <small>Local demo</small>
          )}
        </div>
      </header>
      {p === 4 ? (
        <Planner go={go} />
      ) : p === 3 ? (
        <Notes
          user={user}
          notes={data[3]}
          folders={data[4] || []}
          refresh={refresh}
          error={error}
        />
      ) : (
        <main>
          <section className="heading">
            <h1>{["Grocery list", "Recipes", "Pantry", "Notes"][p]}</h1>
            <button
              className="green"
              onClick={() => E(p === 1 ? { category: folder || "Meals" } : {})}
            >
              <Plus /> Add {types[p]}
            </button>
          </section>
          {!edit && error}
          {p === 1 ? (
            <Recipes
              {...{
                catalog,
                error,
                list,
                folder,
                setFolder,
                save,
                busy,
                changePart,
              }}
              edit={E}
            />
          ) : p === 0 ? (
            <div className="layout">
              <div>
                <input
                  type="search"
                  className="grocerySearch"
                  aria-label="Search groceries"
                  placeholder="Search groceries"
                  value={query}
                  onChange={(e) => Q(e.target.value)}
                />
                <div className="filters">
                  {["All", "To buy", "Checked"].map((s, i) => (
                    <button
                      key={s}
                      className={filter === s ? "selected" : ""}
                      onClick={() => F(s)}
                    >
                      {s}{" "}
                      <small>
                        {[list.length, list.length - done, done][i]}
                      </small>
                    </button>
                  ))}
                </div>
                {bulk.active ? (
                  bulk.bar
                ) : (
                  <div className="checkout">
                    <button
                      className="green"
                      onClick={checkout}
                      disabled={busy || !done}
                    >
                      <Refrigerator />
                      Move checked to pantry ({done})
                    </button>
                    {bulk.bar}
                  </div>
                )}
                {notice && <p role="status">{notice}</p>}
                {categories.map((cat, i) => {
                  const rows = groceryMatches
                    .filter(
                      (x) =>
                        (categories.includes(x.category)
                          ? x.category
                          : "Other") === cat,
                    )
                    .sort(
                      (a, b) =>
                        Number(a.is_checked) - Number(b.is_checked) ||
                        a.item_name.localeCompare(b.item_name),
                    );
                  const Icon = [
                    Leaf,
                    Milk,
                    Croissant,
                    Fish,
                    Package,
                    Soup,
                    CakeSlice,
                    Snowflake,
                    CupSoda,
                    BottleWine,
                    ScrollText,
                    SprayCan,
                    Pill,
                    SoapDispenserDroplet,
                    ShoppingBag,
                  ][i];
                  return rows.length ? (
                    <article key={cat} className="stockGroup groceryGroup">
                      <h3>
                        <i className={"color" + (i % 4)}>
                          <Icon />
                        </i>
                        {cat}
                        <small>{rows.length}</small>
                      </h3>
                      {rows.map((x) => (
                        <div
                          key={x.id}
                          className={
                            "row stockRow groceryRow " +
                            (x.is_checked ? "checked" : "")
                          }
                        >
                          {bulk.active ? (
                            bulk.box(x.id, x.item_name)
                          ) : (
                            <button
                              role="checkbox"
                              aria-label={x.item_name}
                              aria-checked={x.is_checked}
                              disabled={busy}
                              onClick={() =>
                                save({ is_checked: !x.is_checked }, x.id)
                              }
                            >
                              <span>{x.is_checked && <Check />}</span>
                            </button>
                          )}
                          <button
                            className="stockName"
                            onClick={() =>
                              bulk.active ? bulk.toggle(x.id) : E(x)
                            }
                          >
                            <b>{x.item_name}</b>
                            {x.stock && (
                              <small>
                                On hand ·{" "}
                                {x.stock.tracking_mode === "status"
                                  ? x.stock.stock_level
                                  : [x.stock.quantity ?? 0, x.stock.unit].join(
                                      " ",
                                    )}
                              </small>
                            )}
                            {bulk.active && (
                              <small>
                                {x.quantity} {x.unit}
                              </small>
                            )}
                          </button>
                          {!bulk.active && (
                            <div
                              className="stepper buy"
                              role="group"
                              aria-label={
                                "Shopping quantity for " + x.item_name
                              }
                            >
                              <small>
                                {x.is_checked ? "In cart" : "To buy"}
                                {x.unit ? " · " + x.unit : ""}
                              </small>
                              <button
                                disabled={busy || !(x.quantity > 1)}
                                aria-label={"Decrease groceries " + x.item_name}
                                onClick={() => adjustGrocery(x, -1)}
                              >
                                <Minus />
                              </button>
                              <button
                                className="stockCount"
                                disabled={busy}
                                aria-label={"Edit quantity for " + x.item_name}
                                onClick={() => E(x)}
                              >
                                {x.quantity ?? 1}
                              </button>
                              <button
                                disabled={busy}
                                aria-label={"Increase groceries " + x.item_name}
                                onClick={() => adjustGrocery(x, 1)}
                              >
                                <Plus />
                              </button>
                            </div>
                          )}
                          {!bulk.active && (
                            <button
                              className="discard"
                              aria-label={"Delete " + x.item_name}
                              title="Delete item"
                              disabled={busy}
                              onClick={() => {
                                if (
                                  confirm(
                                    "Permanently delete “" +
                                      x.item_name +
                                      "” from the grocery list?",
                                  )
                                )
                                  save(null, x.id);
                              }}
                            >
                              <Trash2 />
                            </button>
                          )}
                        </div>
                      ))}
                    </article>
                  ) : null;
                })}
                {query.trim() && !groceryMatches.length ? (
                  <p>No matches in this view.</p>
                ) : (
                  (!list.length ||
                    (filter === "To buy" && done === list.length) ||
                    (filter === "Checked" && !done)) && (
                    <p>
                      {!list.length
                        ? "Add your first grocery above."
                        : filter === "Checked"
                          ? "Nothing checked yet."
                          : "Everything’s in the basket!"}
                    </p>
                  )
                )}
              </div>
              <aside>
                <article className="progress">
                  <img src={bag} />
                  <h2>Shopping progress</h2>
                  <div className="number">
                    {done} <em>/ {list.length}</em>
                  </div>
                  items checked
                  <progress value={done} max={list.length || 1} />
                </article>
                <article className="quick">
                  <h2>
                    <Zap />
                    Quick add
                  </h2>
                  {stars.map(({ id, name, unit, category }) => (
                    <button
                      key={id}
                      disabled={busy}
                      onClick={() => {
                        F("To buy");
                        Q("");
                        const normalize = (s) => (s || "").trim().toLowerCase();
                        const matches = list.filter(
                          (x) =>
                            normalize(x.item_name) === normalize(name) &&
                            normalize(x.unit) === normalize(unit),
                        );
                        if (!matches.length)
                          save({
                            ...item(name, 1, unit || ""),
                            pantry_id: id,
                            category: category || "Other",
                          });
                        else if (matches.every((x) => x.is_checked))
                          save({ is_checked: false }, matches[0].id);
                      }}
                    >
                      <Plus />
                      {name}
                      {unit ? " · " + unit : ""}
                    </button>
                  ))}
                  <button className="manageStars" onClick={() => go(2)}>
                    {stars.length ? "Manage favorites" : "Star items in Pantry"}
                  </button>
                </article>
              </aside>
            </div>
          ) : (
            <>
              <input
                placeholder={"Search " + names[p].toLowerCase()}
                value={query}
                onChange={(e) => Q(e.target.value)}
              />
              <Pantry
                rows={matched}
                busy={busy}
                edit={E}
                adjust={adjust}
                changeLevel={(x, level) =>
                  save(
                    {
                      stock_level: level,
                      in_stock: level !== "out",
                      updated_at: new Date().toISOString(),
                    },
                    x.id,
                  )
                }
                toggleStar={(x) => save({ favorite: !x.favorite }, x.id)}
              />
            </>
          )}
        </main>
      )}
      {edit && (
        <Editor
          {...{ catalog, p, edit, user, save, busy, error }}
          close={() => {
            E(null);
            R("");
          }}
        />
      )}
    </>
  );
}
function Editor({ catalog, p, edit: x, user, save, busy, error, close }) {
  const [ingredients, I] = useState(x.recipe_ingredients || [item("")]);
  const [title, T] = useState(x.item_name || "");
  const [unit, U] = useState(x.unit || "");
  const [qty, N] = useState(x.quantity ?? 1);
  const [link, L] = useState(x.pantry_id || (x.id ? "none" : ""));
  const supply = resolve(catalog || [], title, link);
  const amount = supply
    ? stockAmount({ quantity: qty, unit: unit.trim() || supply.unit }, supply)
    : null;
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (p === 0 && supply && amount == null) return;
    const updated_at = new Date().toISOString();
    const quantities = { quantity: +f.quantity, unit: f.unit ?? x.unit ?? "" };
    save(
      [
        {
          item_name: f.title.trim(),
          ...quantities,
          category: f.category,
          is_checked: !!x.is_checked,
          ...(supply
            ? { ...grocery(supply, amount), is_checked: !!x.is_checked }
            : { pantry_id: null }),
        },
        {
          title: f.title.trim(),
          instructions: f.body,
          category: f.recipeFolder,
          prep_minutes: f.minutes ? +f.minutes : null,
          recipe_ingredients:
            p !== 1
              ? []
              : ingredients.map((_, i) => ({
                  ...item(
                    f["ingredient" + i].trim(),
                    f["amount" + i] ? +f["amount" + i] : null,
                    f["unit" + i],
                  ),
                  pantry_id:
                    resolve(catalog || [], f["ingredient" + i], f["link" + i])
                      ?.id ?? null,
                })),
        },
        {
          name: f.title.trim(),
          ...quantities,
          tracking_mode: f.tracking_mode,
          stock_level:
            f.stock_level ||
            (+f.quantity > 0
              ? +f.quantity <= +f.minimum_stock
                ? "low"
                : "good"
              : "out"),
          package_size: +f.package_size || (x.package_size ?? 1),
          minimum_stock:
            f.minimum_stock === undefined
              ? (x.minimum_stock ?? 0)
              : +f.minimum_stock,
          grams_per_cup: +f.grams_per_cup || null,
          ingredient_aliases: (f.aliases || "")
            .split("\n")
            .map((v) => v.trim())
            .filter(Boolean),
          location: f.location,
          category: f.stockCategory,
          in_stock: f.stock_level ? f.stock_level !== "out" : +f.quantity > 0,
          updated_at,
        },
      ][p],
    );
  }
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <form onSubmit={submit}>
        <section>
          <h2>
            {x.id ? "Edit" : "Add"} {types[p]}
          </h2>
          <button type="button" onClick={close} aria-label="Close">
            <X />
          </button>
        </section>
        <label>
          {p % 2 ? "Title" : "Name"}
          <input
            autoFocus
            name="title"
            pattern=".*\S.*"
            required
            defaultValue={x.title || x.name || x.item_name}
            onChange={(e) => {
              if (p === 0) {
                T(e.target.value);
                L("");
              }
            }}
            list={p === 0 ? "pantryChoices" : undefined}
          />
        </label>
        {p % 2 === 0 ? (
          <>
            {p === 0 && (
              <>
                <datalist id="pantryChoices">
                  {(catalog || []).map((y) => (
                    <option key={y.id} value={y.name} />
                  ))}
                </datalist>
                <label>
                  Pantry match
                  <select
                    value={link}
                    onChange={(e) => {
                      L(e.target.value);
                      const y = catalog?.find((v) => v.id === e.target.value);
                      if (y) {
                        T(y.name);
                        e.target.form.elements.title.value = y.name;
                      }
                    }}
                  >
                    <option value="">
                      Auto ·{" "}
                      {resolve(catalog || [], title, "")?.name ||
                        "No unique match"}
                    </option>
                    <option value="none">Keep separate</option>
                    {(catalog || []).map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name} · {label(y.unit)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {p === 2 ? (
              <IngredientFields x={x} />
            ) : (
              <section>
                <label>
                  Quantity
                  <input
                    required
                    type="number"
                    step="any"
                    min={p === 2 ? 0 : 0.001}
                    name="quantity"
                    value={qty}
                    onChange={(e) => N(e.target.value)}
                  />
                </label>
                <label>
                  Unit
                  <input
                    name="unit"
                    value={unit}
                    onChange={(e) => U(e.target.value)}
                    placeholder={supply ? label(supply.unit) : "e.g. kg"}
                  />
                </label>
              </section>
            )}{" "}
            {p === 0 && supply && (
              <small role="status">
                {amount == null
                  ? "Check the quantity and unit. No safe conversion is available."
                  : "Shopping for " +
                    amount +
                    " " +
                    label(supply.unit) +
                    " · " +
                    supply.name +
                    ". Type package for " +
                    supply.package_size +
                    " " +
                    label(supply.unit) +
                    " per package."}
              </small>
            )}
            <label>
              {p ? "Location" : "Category"}
              <select
                disabled={p === 0 && !!supply}
                key={supply?.id || "category"}
                name={p ? "location" : "category"}
                defaultValue={
                  p ? x.location : supply?.category || x.category || "Other"
                }
              >
                {(p ? locations : categories).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {p === 2 && (
              <label>
                Category
                <select
                  name="stockCategory"
                  defaultValue={x.category || "Other"}
                >
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}
          </>
        ) : (
          <>
            {p === 1 && (
              <>
                <label>
                  Folder
                  <select
                    name="recipeFolder"
                    defaultValue={x.category || "Meals"}
                  >
                    {sections.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Prep time in minutes
                  <input
                    name="minutes"
                    type="number"
                    min="0"
                    defaultValue={x.prep_minutes}
                  />
                </label>
                Ingredients
                <div className="recipeRows">
                  {ingredients.map((a, i) => (
                    <RecipeRow
                      key={i}
                      a={a}
                      linked={catalog?.find((y) => y.id === a.pantry_id)}
                      busy={busy}
                      change={(patch) =>
                        I(
                          ingredients.map((v, j) =>
                            i === j ? { ...v, ...patch } : v,
                          ),
                        )
                      }
                    >
                      <div className="recipeLine">
                        <section>
                          <input
                            required
                            name={"ingredient" + i}
                            onChange={(e) =>
                              I(
                                ingredients.map((y, j) =>
                                  j === i
                                    ? {
                                        ...y,
                                        item_name: e.target.value,
                                        pantry_id: undefined,
                                      }
                                    : y,
                                ),
                              )
                            }
                            placeholder="Ingredient"
                            defaultValue={a.item_name}
                          />
                          <input
                            placeholder="Qty"
                            type="number"
                            min=".001"
                            step="any"
                            name={"amount" + i}
                            aria-label="Amount"
                            value={a.quantity ?? ""}
                            onChange={(e) =>
                              I(
                                ingredients.map((v, j) =>
                                  i === j
                                    ? { ...v, quantity: e.target.value }
                                    : v,
                                ),
                              )
                            }
                          />
                          <input
                            name={"unit" + i}
                            placeholder="Unit"
                            value={a.unit || ""}
                            onChange={(e) =>
                              I(
                                ingredients.map((v, j) =>
                                  i === j ? { ...v, unit: e.target.value } : v,
                                ),
                              )
                            }
                          />
                        </section>
                        <LinkField
                          key={a.item_name}
                          items={catalog || []}
                          name={a.item_name}
                          field={"link" + i}
                          initial={a.pantry_id === null ? "none" : a.pantry_id}
                        />
                      </div>
                    </RecipeRow>
                  ))}
                </div>
                <section>
                  <button
                    type="button"
                    onClick={() => I([...ingredients, item("")])}
                  >
                    + Ingredient
                  </button>
                  <button
                    type="button"
                    disabled={!ingredients.length}
                    onClick={() => I(ingredients.slice(0, -1))}
                  >
                    Remove last
                  </button>
                </section>
              </>
            )}
            <label>
              {p === 1 ? "Instructions" : "Note"}
              <textarea
                name="body"
                rows="5"
                defaultValue={x.content || x.instructions}
              />
            </label>
          </>
        )}
        {error}
        <section>
          {x.id && (
            <button
              disabled={busy}
              type="button"
              onClick={() =>
                confirm("Delete this " + types[p] + "?") && save(null)
              }
            >
              <Trash2 />
              Delete
            </button>
          )}
          <button
            disabled={
              busy ||
              (p < 2 && !catalog) ||
              (p === 0 && !!supply && amount == null)
            }
            className="green"
          >
            Save {types[p]}
          </button>
        </section>
      </form>
    </dialog>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
