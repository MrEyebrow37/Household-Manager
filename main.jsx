import { SortTasks } from "./SortTasks";
import { PasskeyLogin, Security, Session } from "./Passkeys";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Folder,
  ListChecks,
  House,
  ShoppingBasket,
  BookOpen,
  Refrigerator,
  NotebookPen,
  Plus,
  Check,
  Leaf,
  Milk,
  Croissant,
  Fish,
  Package,
  ShoppingBag,
  Ellipsis,
  LogOut,
  X,
  Trash2,
  Lock,
  Users,
  Zap,
} from "lucide-react";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/fraunces/latin-500.css";
import "./style.css";
import bag from "./bag.svg";
import { db, check, load, write, categories, locations, item } from "./data";
const names = ["Groceries", "Recipes", "Pantry", "Notes"],
  icons = [ShoppingBasket, BookOpen, Refrigerator, NotebookPen],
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
        <Home user={user} />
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
  const [folder, setFolder] = useState(null);
  const [p, P] = useState(0),
    [data, D] = useState([[], [], [], []]),
    [edit, E] = useState(null),
    [err, R] = useState(""),
    [busy, B] = useState(false),
    [filter, F] = useState("All"),
    [query, Q] = useState("");
  const version = useRef(0);
  async function refresh() {
    const v = ++version.current;
    try {
      const next = await load();
      if (v === version.current) D(next);
    } catch (e) {
      R(e.message);
    }
  }
  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    const chan = db
      ?.channel("shopping")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "grocery_items" },
        refresh,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });
    return () => {
      window.removeEventListener("focus", refresh);
      if (chan) db.removeChannel(chan);
    };
  }, []);
  function go(i) {
    setFolder(null);
    P(i);
    F("All");
    Q("");
    E(null);
    R("");
    refresh();
  }
  async function save(x, id = edit?.id, page = p) {
    if (busy) return;
    B(true);
    R("");
    try {
      await write(
        page,
        id,
        x,
        page === 3
          ? (edit || data[3].find((n) => n.id === id))?.updated_at
          : null,
      );
      if (page === 3 && edit && x) {
        Q("");
        if (folder !== null) setFolder(x.folder);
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
  const list = data[p],
    done = list.filter((x) => x.is_checked).length;
  const folders = [
    ...new Set(data[3].map((n) => n.folder).filter(Boolean)),
  ].sort();
  const matched = list.filter(
    (x) =>
      (p !== 3 || folder === null || (x.folder || "") === folder) &&
      JSON.stringify([
        x.title,
        x.name,
        x.content,
        x.tags,
        x.folder,
        x.checklist?.map((t) => t.text),
        x.recipe_ingredients,
      ])
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const error = err && <p role="alert">{err}</p>;
  return (
    <>
      <header>
        <div>
          {brand}
          <nav>
            {names.map((n, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={n}
                  className={p === i ? "active" : ""}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {n}
                </button>
              );
            })}
          </nav>
          {db && <Security user={user} />}
          {db ? (
            <button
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
      <main>
        <section className="heading">
          <h1>{["Grocery list", "Recipes", "Pantry", "Notes"][p]}</h1>
          <button className="green" onClick={() => E({})}>
            <Plus /> Add {types[p]}
          </button>
        </section>
        {!edit && error}
        {p === 3 && (
          <div className="folders">
            {[null, "", ...folders].map((f) => (
              <button
                key={JSON.stringify(f)}
                aria-pressed={f === folder}
                onClick={() => setFolder(f)}
              >
                <Folder />
                {f === null ? "All notes" : f || "Unfiled"}
                <small>
                  {
                    list.filter((n) => f === null || (n.folder || "") === f)
                      .length
                  }
                </small>
              </button>
            ))}
          </div>
        )}
        {p === 0 ? (
          <div className="layout">
            <div>
              <div className="filters">
                {["All", "To buy", "Checked"].map((s, i) => (
                  <button
                    key={s}
                    className={filter === s ? "selected" : ""}
                    onClick={() => F(s)}
                  >
                    {s}{" "}
                    <small>{[list.length, list.length - done, done][i]}</small>
                  </button>
                ))}
              </div>
              {categories.map((cat, i) => {
                const rows = list.filter(
                  (x) =>
                    (categories.includes(x.category) ? x.category : "Other") ===
                      cat &&
                    (filter === "All" ||
                      x.is_checked === (filter === "Checked")),
                );
                const Icon = [
                  Leaf,
                  Milk,
                  Croissant,
                  Fish,
                  Package,
                  ShoppingBag,
                ][i];
                return rows.length ? (
                  <article key={cat}>
                    <h3>
                      <i className={"color" + i}>
                        <Icon />
                      </i>
                      {cat}
                      <small>{rows.length}</small>
                    </h3>
                    {rows.map((x) => (
                      <div
                        key={x.id}
                        className={"row " + (x.is_checked ? "checked" : "")}
                      >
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
                        <button className="detail" onClick={() => E(x)}>
                          <b>{x.item_name}</b>
                          <em>
                            {x.quantity} {x.unit}
                          </em>
                          <Ellipsis />
                        </button>
                      </div>
                    ))}
                  </article>
                ) : null;
              })}
              {(!list.length ||
                (filter === "To buy" && done === list.length) ||
                (filter === "Checked" && !done)) && (
                <p>
                  {!list.length
                    ? "Add your first grocery above."
                    : filter === "Checked"
                      ? "Nothing checked yet."
                      : "Everything’s in the basket!"}
                </p>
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
                {[
                  "Milk",
                  "Eggs",
                  "Bread",
                  "Bananas",
                  "Apples",
                  "Butter",
                  "Rice",
                  "Coffee",
                ].map((s, i) => (
                  <button
                    key={s}
                    disabled={busy}
                    onClick={() => {
                      F("All");
                      save(item(s, 1, "", [1, 1, 2, 0, 0, 1, 4, 4][i]));
                    }}
                  >
                    <Plus />
                    {s}
                  </button>
                ))}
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
            <div className="grid">
              {matched.map((x) => (
                <article key={x.id}>
                  <button className="card" onClick={() => E(x)}>
                    <h2>{x.title || x.name || "Untitled"}</h2>
                    {p === 3 ? (
                      <>
                        <small>
                          {x.is_shared || x.shared_email ? <Users /> : <Lock />}
                          {audience(x, user)}
                        </small>
                        {x.folder && (
                          <small>
                            <Folder />
                            {x.folder}
                          </small>
                        )}
                        <p>{x.content}</p>
                        {x.tags?.map((t) => "#" + t + " ")}
                      </>
                    ) : p === 2 ? (
                      <p>
                        {x.location} ·{" "}
                        {x.in_stock
                          ? x.quantity + " " + x.unit
                          : "Out of stock"}
                      </p>
                    ) : (
                      <>
                        <small>{x.prep_minutes || 0} min</small>
                        <p>
                          {x.recipe_ingredients
                            .map((a) => a.item_name)
                            .join(", ")}
                        </p>
                        <p>{x.instructions}</p>
                      </>
                    )}
                  </button>
                  {p === 3 && x.checklist?.length > 0 && (
                    <div className="tasks">
                      <small>
                        <ListChecks />
                        {x.checklist.filter((t) => t.done).length} of{" "}
                        {x.checklist.length} complete
                      </small>
                      <SortTasks
                        items={x.checklist}
                        busy={busy}
                        commit={(checklist) =>
                          save(
                            { checklist, updated_at: new Date().toISOString() },
                            x.id,
                          )
                        }
                      >
                        {(t, i) => (
                          <label key={i}>
                            <input
                              type="checkbox"
                              checked={t.done}
                              disabled={busy}
                              onChange={() =>
                                save(
                                  {
                                    checklist: x.checklist.map((task, j) =>
                                      i === j
                                        ? { ...task, done: !task.done }
                                        : task,
                                    ),
                                    updated_at: new Date().toISOString(),
                                  },
                                  x.id,
                                )
                              }
                            />
                            {t.done ? <s>{t.text}</s> : t.text}
                          </label>
                        )}
                      </SortTasks>
                    </div>
                  )}
                  {p !== 3 && (
                    <button
                      disabled={
                        busy || (p === 1 && !x.recipe_ingredients.length)
                      }
                      onClick={() =>
                        save(
                          p === 2
                            ? item(x.name, 1, x.unit)
                            : x.recipe_ingredients.map((a) => ({
                                ...item(a.item_name, a.quantity, a.unit),
                                added_from_recipe: x.id,
                              })),
                          null,
                          0,
                        )
                      }
                    >
                      <Plus />
                      Add {p === 1 ? "ingredients " : ""}to groceries
                    </button>
                  )}
                </article>
              ))}
            </div>
            {!matched.length && (
              <p>
                {query
                  ? "No matches."
                  : "Add your first " + types[p] + " above."}
              </p>
            )}
          </>
        )}
      </main>
      {edit && (
        <Editor
          {...{ p, edit, user, save, busy, error, folders, folder }}
          close={() => {
            E(null);
            R("");
          }}
        />
      )}
    </>
  );
}
function audience(x, user) {
  return x.is_shared
    ? "Household"
    : x.shared_email
      ? x.user_id === user.id
        ? "Shared with " + x.shared_email
        : "Shared with you"
      : "Private";
}
function Editor({
  folders,
  folder,
  p,
  edit: x,
  user,
  save,
  busy,
  error,
  close,
}) {
  const [ingredients, I] = useState(x.recipe_ingredients || [item("")]);
  const [tasks, setTasks] = useState(x.checklist || []);
  const [people, setPeople] = useState([]);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    if (p !== 3) return;
    if (!db) {
      setPeople(["alex@example.com"]);
      return;
    }
    check(db.rpc("note_recipients"))
      .then(setPeople)
      .catch(() => setWarning("Could not load household members."));
  }, [p]);
  const owner = !x.id || x.user_id === user.id;
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const updated_at = new Date().toISOString();
    const quantities = { quantity: +f.quantity, unit: f.unit };
    save(
      [
        {
          item_name: f.title.trim(),
          ...quantities,
          category: f.category,
          is_checked: !!x.is_checked,
        },
        {
          title: f.title.trim(),
          instructions: f.body,
          prep_minutes: f.minutes ? +f.minutes : null,
          recipe_ingredients:
            p !== 1
              ? []
              : ingredients.map((_, i) =>
                  item(
                    f["ingredient" + i].trim(),
                    +f["amount" + i],
                    f["unit" + i],
                  ),
                ),
        },
        {
          name: f.title.trim(),
          ...quantities,
          location: f.location,
          in_stock: +f.quantity > 0,
          updated_at,
        },
        {
          title: f.title.trim(),
          content: f.body,
          tags: (f.tags || "")
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          folder: (f.folder || "").trim(),
          checklist: tasks
            .map((t) => ({ ...t, text: t.text.trim() }))
            .filter((t) => t.text),
          ...(owner
            ? {
                is_shared: f.share === "household",
                shared_email: f.share?.includes("@") ? f.share : null,
              }
            : {}),
          updated_at,
          ...(!x.id ? { user_id: user.id } : {}),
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
          />
        </label>
        {p % 2 === 0 ? (
          <>
            <section>
              <label>
                Quantity
                <input
                  required
                  type="number"
                  step="any"
                  min={p === 2 ? 0 : 0.001}
                  name="quantity"
                  defaultValue={x.quantity ?? 1}
                />
              </label>
              <label>
                Unit
                <input
                  name="unit"
                  defaultValue={x.unit}
                  placeholder="e.g. kg"
                />
              </label>
            </section>
            <label>
              {p ? "Location" : "Category"}
              <select
                name={p ? "location" : "category"}
                defaultValue={p ? x.location : x.category || "Other"}
              >
                {(p ? locations : categories).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            {p === 1 && (
              <>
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
                {ingredients.map((a, i) => (
                  <section key={i}>
                    <input
                      required
                      name={"ingredient" + i}
                      placeholder="Ingredient"
                      defaultValue={a.item_name}
                    />
                    <input
                      required
                      type="number"
                      min=".001"
                      step="any"
                      name={"amount" + i}
                      aria-label="Amount"
                      defaultValue={a.quantity}
                    />
                    <input
                      name={"unit" + i}
                      placeholder="Unit"
                      defaultValue={a.unit}
                    />
                  </section>
                ))}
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
            {p === 3 && (
              <>
                <label>
                  Tags
                  <input
                    name="tags"
                    defaultValue={x.tags?.join(", ")}
                    placeholder="Separate with commas"
                  />
                </label>
                <label>
                  Folder
                  <input
                    name="folder"
                    list="folders"
                    defaultValue={x.folder ?? folder ?? ""}
                    placeholder="Choose or type a new folder"
                  />
                </label>
                <datalist id="folders">
                  {folders.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
                {owner ? (
                  <label>
                    Share with
                    <select
                      name="share"
                      defaultValue={
                        x.shared_email ||
                        (x.is_shared ? "household" : "private")
                      }
                    >
                      <option value="private">Only me</option>
                      <option value="household">Entire household</option>
                      {[
                        ...new Set([x.shared_email, ...people].filter(Boolean)),
                      ].map((email) => (
                        <option key={email} value={email}>
                          {email}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <small>
                    <Users />
                    {audience(x, user)} · Only the owner can change sharing
                  </small>
                )}
                {warning}
                <div className="tasks">
                  <small>
                    <ListChecks />
                    Checklist
                  </small>
                  <SortTasks items={tasks} busy={busy} commit={setTasks}>
                    {(t, i) => {
                      const change = (patch) =>
                        setTasks(
                          tasks.map((a, j) =>
                            i === j ? { ...a, ...patch } : a,
                          ),
                        );
                      return (
                        <section key={i}>
                          <input
                            type="checkbox"
                            aria-label={"Complete task " + (i + 1)}
                            checked={t.done}
                            onChange={() => change({ done: !t.done })}
                          />
                          <input
                            aria-label={"Task " + (i + 1)}
                            placeholder="Task"
                            value={t.text}
                            onChange={(e) => change({ text: e.target.value })}
                          />
                          <button
                            type="button"
                            aria-label="Remove task"
                            onClick={() =>
                              setTasks(tasks.filter((_, j) => j !== i))
                            }
                          >
                            <X />
                          </button>
                        </section>
                      );
                    }}
                  </SortTasks>
                  <button
                    type="button"
                    onClick={() =>
                      setTasks([...tasks, { done: false, text: "" }])
                    }
                  >
                    <Plus />
                    Add task
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {error}
        <section>
          {owner && x.id && (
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
          <button disabled={busy} className="green">
            Save {types[p]}
          </button>
        </section>
      </form>
    </dialog>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
