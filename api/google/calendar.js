const crypto = require("node:crypto");
const site = "https://mulberryhouseholdmanager.vercel.app";
const redirect_uri = site + "/api/google/callback";
const scope = "https://www.googleapis.com/auth/calendar.app.created";
const base = "https://www.googleapis.com/calendar/v3/calendars";
const nonce = () => crypto.randomBytes(32).toString("base64url");
const cookie = "__Host-meal-oauth";
function fail(code) {
  throw Object.assign(new Error(code), { code });
}
function key(purpose) {
  return crypto.hkdfSync(
    "sha256",
    process.env.GOOGLE_CLIENT_SECRET,
    "mulberry-calendar-v1",
    purpose,
    32,
  );
}
function seal(obj, purpose) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(purpose), iv);
  return Buffer.concat([
    iv,
    c.update(JSON.stringify(obj)),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64url");
}
function open(value, purpose) {
  try {
    const b = Buffer.from(value, "base64url");
    const d = crypto.createDecipheriv(
      "aes-256-gcm",
      key(purpose),
      b.subarray(0, 12),
    );
    d.setAuthTag(b.subarray(-16));
    return JSON.parse(
      Buffer.concat([d.update(b.subarray(12, -16)), d.final()]),
    );
  } catch {
    fail("reconnect");
  }
}
async function request(url, options = {}, allow = []) {
  const r = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (allow.includes(r.status)) return null;
  if (!r.ok) {
    if (
      r.status === 401 ||
      (r.status === 400 && (await r.json()).error === "invalid_grant")
    )
      fail("reconnect");
    fail("sync");
  }
  return r.status === 204 ? {} : r.json();
}
function token(params) {
  return request("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      ...params,
    }),
  });
}
function google(access) {
  return (path, method = "GET", payload, allow) =>
    request(
      base + path,
      {
        method,
        headers: {
          Authorization: "Bearer " + access,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      },
      allow,
    );
}
function database(auth, home) {
  if (!/^Bearer [\w.-]+$/.test(auth) || !/^[-a-f0-9]{36}$/.test(home))
    fail("access");
  const headers = {
    Authorization: auth,
    apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    "X-Client-Info": "hearth/" + home,
    "Content-Type": "application/json",
  };
  const call = (path, opts) =>
    request("https://njoktedmhbhhjdrxdiwr.supabase.co/rest/v1/" + path, {
      headers,
      ...opts,
    });
  return {
    async link(replacement) {
      const data = await call("rpc/calendar_link", {
        method: "POST",
        body: JSON.stringify({ replacement }),
      });
      if (data.home !== home) fail("access");
      return data;
    },
    async meals(since) {
      const rows = [];
      for (let i = 0; ; i += 100) {
        const page = await call(
          "meal_plans?select=id,title,slot,meal_date,batches,recipes(title,instructions,recipe_ingredients(position,item_name,quantity,unit))&order=id&meal_date=gte." +
            encodeURIComponent(since) +
            "&limit=100&offset=" +
            i,
        );
        rows.push(...page);
        if (page.length < 100) return rows;
      }
    },
  };
}
function event(m) {
  const recipe = m.recipes;
  const next = new Date(m.meal_date + "T00:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  const ingredients = recipe?.recipe_ingredients
    ?.sort((a, b) => a.position - b.position)
    .map((a) =>
      [
        a.quantity == null
          ? ""
          : Number((a.quantity * m.batches).toPrecision(10)),
        a.unit,
        a.item_name,
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join("\n");
  const escape = (s) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return {
    summary: m.slot + " · " + (recipe?.title || m.title),
    description: escape(
      [
        site + "/?planner=1",
        recipe && "Batches: " + m.batches,
        ingredients,
        recipe?.instructions,
      ]
        .filter(Boolean)
        .join("\n\n"),
    ).slice(0, 8000),
    start: { date: m.meal_date },
    end: { date: next.toISOString().slice(0, 10) },
    extendedProperties: { private: { mulberryMeal: m.id } },
  };
}
async function sync(db, link) {
  const access = await token({
    refresh_token: link.refresh,
    grant_type: "refresh_token",
  });
  const call = google(access.access_token);
  const path = "/" + encodeURIComponent(link.calendar) + "/events";
  const rows = await db.meals(link.since);
  const existing = new Map();
  let page;
  do {
    const list = await call(
      path +
        "?maxResults=250" +
        (page ? "&pageToken=" + encodeURIComponent(page) : ""),
      "GET",
      undefined,
      [404],
    );
    if (!list) fail("reconnect");
    for (const item of list.items || []) {
      const id = item.extendedProperties?.private?.mulberryMeal;
      if (id) existing.set(id, item);
    }
    page = list.nextPageToken;
  } while (page);
  for (const m of rows) {
    const want = event(m),
      old = existing.get(m.id);
    if (!old) {
      const id = "ab" + m.id.replaceAll("-", "");
      const added = await call(path, "POST", { ...want, id }, [409]);
      if (!added) {
        const conflict = await call(
          path + "/" + id,
          "GET",
          undefined,
          [410, 404],
        );
        if (conflict?.status === "cancelled" || !conflict)
          await call(path, "POST", want);
        else if (conflict.extendedProperties?.private?.mulberryMeal !== m.id)
          fail("sync");
      }
    } else if (
      old.summary !== want.summary ||
      old.description !== want.description ||
      old.start?.date !== want.start.date ||
      old.end?.date !== want.end.date
    ) {
      await call(path + "/" + encodeURIComponent(old.id), "PATCH", want);
    }
    existing.delete(m.id);
  }
  for (const old of existing.values())
    await call(
      path + "/" + encodeURIComponent(old.id),
      "DELETE",
      undefined,
      [404, 410],
    );
  return rows.length;
}
async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST" || req.headers.origin !== site)
    return res.status(403).end();
  if (
    !process.env.GOOGLE_CLIENT_SECRET ||
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  )
    return res.status(503).json({ error: "config" });
  try {
    const { action, home } = req.body || {},
      auth = req.headers.authorization;
    const db = database(auth, home),
      info = await db.link();
    const status = { owner: info.owner, connected: !!info.sealed };
    if (action === "status") return res.json(status);
    if (action === "sync") {
      if (!info.sealed) return res.json(status);
      const count = await sync(db, open(info.sealed, home));
      return res.json({ ...status, count });
    }
    if (!info.owner) fail("access");
    if (action === "disconnect") {
      await db.link("");
      return res.json({ owner: true, connected: false });
    }
    if (action !== "connect") fail("access");
    const state = nonce(),
      verifier = nonce();
    const code_challenge = crypto
      .createHash("sha256")
      .update(verifier)
      .digest("base64url");
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      redirect_uri,
      scope,
      response_type: "code",
      access_type: "offline",
      prompt: "consent",
      state,
      code_challenge,
      code_challenge_method: "S256",
    });
    const data = seal(
      { home, auth, state, verifier, until: Date.now() + 600000 },
      "oauth",
    );
    if (data.length > 3900) fail("access");
    res.setHeader(
      "Set-Cookie",
      cookie +
        "=" +
        data +
        "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600",
    );
    return res.json({
      url: "https://accounts.google.com/o/oauth2/v2/auth?" + params,
    });
  } catch (e) {
    return res
      .status(400)
      .json({
        error: ["access", "reconnect"].includes(e.code) ? e.code : "sync",
      });
  }
}
async function callback(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Set-Cookie",
    cookie + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
  );
  let result = "failed";
  try {
    const flow = open(req.cookies[cookie], "oauth");
    if (
      flow.until < Date.now() ||
      req.query.state !== flow.state ||
      typeof req.query.code !== "string"
    )
      fail("access");
    const db = database(flow.auth, flow.home),
      info = await db.link();
    if (!info.owner) fail("access");
    const creds = await token({
      code: req.query.code,
      code_verifier: flow.verifier,
      redirect_uri,
      grant_type: "authorization_code",
    });
    if (!creds.refresh_token || !creds.scope?.split(" ").includes(scope))
      fail("access");
    const call = google(creds.access_token);
    let previous;
    if (info.sealed)
      try {
        previous = open(info.sealed, flow.home);
      } catch {}
    const found =
      previous &&
      (await call(
        "/" + encodeURIComponent(previous.calendar),
        "GET",
        undefined,
        [403, 404],
      ));
    const calendar =
      found || (await call("", "POST", { summary: "Meal Plan · Mulberry" }));
    const since = found
      ? previous.since
      : new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    await db.link(
      seal(
        { refresh: creds.refresh_token, calendar: calendar.id, since },
        flow.home,
      ),
    );
    result = "connected";
  } catch {}
  return res.redirect(303, site + "/?calendar=" + result);
}
module.exports = handler;
module.exports.callback = callback;
