import { createClient } from "@supabase/supabase-js";
export const selectedHome = sessionStorage.getItem("hearth-home") || "pick";
const key =
  import.meta.env.VITE_DEMO === "true"
    ? null
    : import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db = key
  ? createClient(import.meta.env.VITE_SUPABASE_URL, key, {
      global: { headers: { "X-Client-Info": "hearth/" + selectedHome } },
      auth: { flowType: "pkce" },
    })
  : null;
export const tables = [
  "grocery_items",
  "recipes",
  "pantry_items",
  "notes",
  "note_folders",
];
export const categories = [
  "Produce",
  "Dairy & eggs",
  "Grains, bread & pasta",
  "Meat & seafood",
  "Snacks & pantry staples",
  "Canned & jarred food",
  "Dessert",
  "Frozen",
  "Drinks",
  "Spices, condiments & sauces",
  "Paper, plastic & household",
  "Cleaning & laundry",
  "Medicine & supplements",
  "Hygiene",
  "Other",
];
export const locations = ["pantry", "fridge", "freezer", "other"];
export function item(
  item_name,
  quantity = 1,
  unit = "",
  c = categories.length - 1,
  is_checked = false,
) {
  return { item_name, quantity, unit, category: categories[c], is_checked };
}
const seed = [
  [
    item("Avocados", 3, "", 0),
    item("Baby spinach", 1, "bag", 0),
    item("Lemons", 4, "", 0),
    item("Oat milk", 1, "carton", 1),
    item("Eggs", 12, "", 1),
    item("Sourdough", 1, "loaf", 2),
    item("Salmon", 2, "fillets", 3),
    item("Tomatoes", 4, "", 0, true),
    item("Olive oil", 1, "bottle", 4, true),
  ],
  [
    {
      title: "Lemon salmon",
      prep_minutes: 20,
      instructions:
        "Season salmon with lemon juice and salt. Bake at 400°F until the center reaches 145°F.",
      recipe_ingredients: [item("Salmon", 2, "fillets"), item("Lemons")],
    },
  ],
  [
    {
      name: "Rice",
      location: "pantry",
      quantity: 2,
      unit: "kg",
      in_stock: true,
    },
    {
      name: "Butter",
      location: "fridge",
      quantity: 0,
      unit: "pack",
      in_stock: false,
    },
  ],
  [
    {
      title: "Weekend plans",
      content: "Visit the farmers’ market on Saturday morning.",
      is_shared: true,
      user_id: "demo",
      tags: ["weekend"],
    },
  ],
].map((list) => list.map((x) => ({ ...x, id: crypto.randomUUID() })));
const cache = "hearth-local-v1";
export async function check(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export async function load(page) {
  if (!db) {
    if (!localStorage.getItem(cache))
      localStorage.setItem(cache, JSON.stringify(seed));
    const all = JSON.parse(localStorage.getItem(cache));
    all[4] ??= [];
    return all;
  }
  return Promise.all(
    tables.map((t, i) =>
      page !== undefined && i !== page && !(page === 3 && i === 4)
        ? []
        : check(
            db
              .from(t)
              .select(
                i === 0
                  ? "*,stock:pantry_items(quantity,unit,tracking_mode,stock_level)"
                  : i === 1
                    ? "id,title,category,prep_minutes,instructions,recipe_ingredients(id,pantry_id,item_name,quantity,unit,position)"
                    : "*",
              )
              .order(
                i === 2 || i === 4
                  ? "name"
                  : i === 3
                    ? "updated_at"
                    : "created_at",
                {
                  ascending: i !== 3,
                },
              ),
          ),
    ),
  );
}
export async function write(page, id, changes, version) {
  const rows = Array.isArray(changes) ? changes : [changes];
  if (!db) {
    const all = await load();
    if (id)
      all[page] = changes
        ? all[page].map((x) => (x.id === id ? { ...x, ...changes } : x))
        : all[page].filter((x) => x.id !== id);
    else
      all[page].push(...rows.map((x) => ({ ...x, id: crypto.randomUUID() })));
    localStorage.setItem(cache, JSON.stringify(all));
    return;
  }
  const t = db.from(tables[page]);
  if (page === 0 && id && version) {
    let q = t.update(changes).eq("id", id).eq("is_checked", version.is_checked);
    for (const field of ["quantity", "unit"])
      q =
        version[field] == null
          ? q.is(field, null)
          : q.eq(field, version[field]);
    const result = await check(q.select("id").maybeSingle());
    if (!result)
      throw Error(
        "This grocery changed. Check its latest quantity and try again.",
      );
    return result;
  }
  if (page === 3 && id && changes && version) {
    const row = await check(
      t
        .update(changes)
        .eq("id", id)
        .eq("updated_at", version)
        .select()
        .maybeSingle(),
    );
    if (!row)
      throw Error(
        "This note changed or is unavailable. Refresh before editing again.",
      );
    return row;
  }
  if (!changes) return check(t.delete().eq("id", id).select().single());
  if (page === 1)
    return check(
      db.rpc("save_categorized_recipe", {
        folder: changes.category,
        rid: id || null,
        name: changes.title,
        steps: changes.instructions,
        minutes: changes.prep_minutes,
        ingredients: changes.recipe_ingredients,
      }),
    );
  return check(
    id ? t.update(changes).eq("id", id).select().single() : t.insert(rows),
  );
}

export async function persistNote(id, patch, version) {
  if (!db) {
    const all = await load();
    const row = {
      ...all[3].find((n) => n.id === id),
      ...patch,
      id: id || crypto.randomUUID(),
      updated_at: new Date().toISOString(),
    };
    all[3] = [row, ...all[3].filter((n) => n.id !== id)];
    localStorage.setItem(cache, JSON.stringify(all));
    return row;
  }
  if (!id) return check(db.from("notes").insert(patch).select().single());
  return write(3, id, patch, version);
}
export async function persistFolder(id, patch) {
  if (db) {
    const table = db.from("note_folders");
    return check(
      (id
        ? (patch ? table.update(patch) : table.delete()).eq("id", id)
        : table.insert(patch)
      )
        .select()
        .single(),
    );
  }
  const all = await load();
  const row = {
    ...all[4].find((f) => f.id === id),
    user_id: "demo",
    ...patch,
    id: id || crypto.randomUUID(),
  };
  all[4] = all[4].filter((f) => f.id !== id);
  if (patch) all[4].push(row);
  else
    all[3].forEach((n) => {
      if (n.folder_id === id) n.folder_id = null;
    });
  localStorage.setItem(cache, JSON.stringify(all));
  return row;
}

export async function deleteGroceries(rows) {
  const ids = rows.map((x) => x.id);
  if (!db) {
    const all = await load();
    all[0] = all[0].filter((x) => !ids.includes(x.id));
    localStorage.setItem(cache, JSON.stringify(all));
    return;
  }
  for (let i = 0; i < ids.length; i += 80) {
    await check(
      db
        .from("grocery_items")
        .delete()
        .in("id", ids.slice(i, i + 80)),
    );
  }
}

export async function adjustStock(target, delta, total, previous) {
  if (db && total !== undefined) {
    const request = db
      .from("pantry_items")
      .update({
        quantity: total,
        in_stock: total > 0,
        updated_at: new Date().toISOString(),
      })
      .eq("id", target);
    const updated = await check(
      (previous == null
        ? request.is("quantity", null)
        : request.eq("quantity", previous)
      )
        .select()
        .maybeSingle(),
    );
    if (!updated)
      throw Error(
        "This item changed. Check the current quantity and try again.",
      );
    return updated;
  }
  if (db) return check(db.rpc("adjust_stock", { target, delta }).single());
  const all = await load();
  const row = all[2].find((x) => x.id === target);
  row.quantity = total ?? Math.max(0, row.quantity + delta);
  row.in_stock = row.quantity > 0;
  localStorage.setItem(cache, JSON.stringify(all));
  return row;
}

export async function stockChecked(ids) {
  if (db) return check(db.rpc("stock_checked", { ids }));
  const all = await load();
  const norm = (s) => (s || "").trim().toLowerCase();
  const moving = all[0].filter((x) => x.is_checked && ids.includes(x.id));
  for (const x of moving) {
    if (!(x.quantity > 0))
      throw Error("Check grocery quantities before moving.");
    let row = all[2].find(
      (y) =>
        norm(y.name) === norm(x.item_name) && norm(y.unit) === norm(x.unit),
    );
    if (!row) {
      row = {
        id: crypto.randomUUID(),
        name: x.item_name,
        quantity: 0,
        unit: x.unit,
        category: x.category,
        location:
          x.category === "Frozen"
            ? "freezer"
            : ["Meat & seafood", "Dairy & eggs"].includes(x.category)
              ? "fridge"
              : "pantry",
      };
      all[2].push(row);
    }
    row.quantity += x.quantity;
    row.in_stock = true;
  }
  all[0] = all[0].filter((x) => !moving.includes(x));
  localStorage.setItem(cache, JSON.stringify(all));
  return moving.length;
}

export async function favoriteItems() {
  if (!db)
    return (await load())[2]
      .filter((x) => x.favorite)
      .sort((a, b) => a.name.localeCompare(b.name));
  return check(
    db
      .from("pantry_items")
      .select("id,name,unit,category")
      .eq("favorite", true)
      .order("name"),
  );
}

export const supplyKey = (name, unit) =>
  JSON.stringify([name, unit].map((v) => (v || "").trim().toLowerCase()));
export async function toBuyTotals() {
  const rows = db
    ? await check(
        db
          .from("grocery_items")
          .select("item_name,unit,quantity")
          .eq("is_checked", false),
      )
    : (await load())[0].filter((g) => !g.is_checked);
  const totals = new Map();
  for (const row of rows) {
    const key = supplyKey(row.item_name, row.unit);
    totals.set(
      key,
      Number(((totals.get(key) || 0) + row.quantity).toPrecision(14)),
    );
  }
  return totals;
}
export async function changeToBuy(x, delta) {
  if (db) return check(db.rpc("adjust_to_buy", { target: x.id, delta }));
  const all = await load();
  const key = supplyKey(x.name, x.unit);
  const matches = all[0].filter(
    (g) => !g.is_checked && supplyKey(g.item_name, g.unit) === key,
  );
  if (delta === 1) {
    if (matches.length) matches[0].quantity++;
    else
      all[0].push({
        ...item(x.name, 1, x.unit),
        id: crypto.randomUUID(),
        category: x.category || "Other",
      });
  } else {
    let left = 1;
    for (const g of matches) {
      const take = Math.min(left, g.quantity);
      g.quantity -= take;
      left -= take;
      if (!g.quantity) all[0] = all[0].filter((y) => y !== g);
      if (!left) break;
    }
  }
  localStorage.setItem(cache, JSON.stringify(all));
  return (await toBuyTotals()).get(key) || 0;
}

export async function ingredientCatalog() {
  if (!db) return (await load())[2];
  return check(
    db
      .from("pantry_items")
      .select(
        "id,name,unit,category,location,quantity,package_size,grams_per_cup,ingredient_aliases,tracking_mode,stock_level",
      )
      .order("name"),
  );
}

export async function updatePart(recipe, index, patch) {
  const a = recipe.recipe_ingredients[index];
  if (db) {
    const req = db
      .from("recipe_ingredients")
      .update(patch)
      .eq("id", a.id)
      .eq("recipe_id", recipe.id);
    const sameUnit =
      a.unit == null ? req.is("unit", null) : req.eq("unit", a.unit);
    const result = await check(
      (a.quantity == null
        ? sameUnit.is("quantity", null)
        : sameUnit.eq("quantity", a.quantity)
      )
        .select("id")
        .maybeSingle(),
    );
    if (!result)
      throw Error(
        "This recipe changed. Check the latest amount and try again.",
      );
  } else {
    const all = await load();
    Object.assign(
      all[1].find((r) => r.id === recipe.id).recipe_ingredients[index],
      patch,
    );
    localStorage.setItem(cache, JSON.stringify(all));
  }
}
