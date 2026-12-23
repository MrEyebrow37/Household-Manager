import React, { useState } from "react";
import {
  Folder,
  ChevronRight,
  BookOpen,
  Plus,
  Pencil,
  ArrowLeft,
} from "lucide-react";
import { label } from "./measures";
import { Review } from "./Links";

export const sections = ["Meals", "Sides", "Desserts"];
export function Recipes({
  catalog,
  error,
  list,
  folder,
  setFolder,
  edit,
  save,
  busy,
}) {
  const [review, setReview] = useState(false);
  const [query, search] = useState("");
  const [open, show] = useState(null);
  const category = (x) => x.category || "Meals";
  const recipe = list.find((x) => x.id === open);
  const q = query.trim().toLowerCase();
  const rows = list
    .filter(
      (x) =>
        (!folder || folder === category(x)) &&
        (!q ||
          [x.title, ...x.recipe_ingredients.map((a) => a.item_name)].some((t) =>
            t.toLowerCase().includes(q),
          )),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
  if (recipe) {
    const parts = recipe.recipe_ingredients;
    const byId = new Map((catalog || []).map((x) => [x.id, x]));
    return (
      <article className="cook">
        <section>
          <button onClick={() => show(null)}>
            <ArrowLeft />
            {folder || "Recipes"}
          </button>
          <button onClick={() => edit(recipe)}>
            <Pencil />
            Edit recipe
          </button>
        </section>
        <small>
          {category(recipe)}
          {recipe.prep_minutes ? " · " + recipe.prep_minutes + " min prep" : ""}
        </small>
        <h2>{recipe.title}</h2>
        <h3>Ingredients</h3>
        <ul>
          {parts.map((a, i) => {
            const linked = byId.get(a.pantry_id);
            return (
              <li key={i}>
                <strong>
                  {[a.quantity, a.unit].filter(Boolean).join(" ")}
                </strong>{" "}
                {a.item_name}
                {catalog && (
                  <small>
                    {linked
                      ? linked.name +
                        " · " +
                        (linked.tracking_mode === "status"
                          ? linked.stock_level
                          : linked.quantity +
                            " " +
                            label(linked.unit) +
                            " on hand")
                      : "No pantry link"}
                  </small>
                )}
              </li>
            );
          })}
        </ul>
        <button
          className="green"
          disabled={busy || !parts.length || !catalog}
          onClick={() => setReview(true)}
        >
          <Plus />
          Add ingredients to groceries
        </button>
        {review && catalog && (
          <Review
            {...{ parts, items: catalog, recipe, save, busy, error }}
            close={() => setReview(false)}
          />
        )}
        <h3>Instructions</h3>
        <p>{recipe.instructions || "No instructions yet."}</p>
      </article>
    );
  }
  return (
    <div className="book">
      {folder && (
        <section>
          <button
            onClick={() => {
              setFolder("");
              search("");
            }}
          >
            <ArrowLeft />
            Recipes
          </button>
          <b>{folder}</b>
        </section>
      )}
      <input
        type="search"
        aria-label="Search recipes"
        placeholder="Search recipes or ingredients"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <ul className="titleRows">
        {!folder && !q
          ? sections.map((s) => (
              <li key={s}>
                <button className="folderRow" onClick={() => setFolder(s)}>
                  <Folder />
                  {s}
                  <small>{list.filter((x) => category(x) === s).length}</small>
                  <ChevronRight />
                </button>
              </li>
            ))
          : rows.map((x) => (
              <li key={x.id}>
                <button className="folderRow" onClick={() => show(x.id)}>
                  <BookOpen />
                  {x.title}
                  <small>{folder ? "" : category(x)}</small>
                  <ChevronRight />
                </button>
              </li>
            ))}
      </ul>
      {(folder || q) && !rows.length && (
        <p>{q ? "No matching recipes." : "No recipes in this folder yet."}</p>
      )}
    </div>
  );
}
