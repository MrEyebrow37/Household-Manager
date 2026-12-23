import React, { useState, useEffect } from "react";
import { db, check } from "./data";

export function Household({ children }) {
  const [access, set] = useState();
  useEffect(() => {
    let live = true,
      version = 0;
    async function refresh() {
      const v = ++version;
      try {
        const result = await check(db.rpc("household_access"));
        if (live && v === version) set(result);
      } catch {
        if (live && v === version)
          set((previous) => (previous === undefined ? false : previous));
      }
    }
    refresh();
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, []);
  if (access) return children;
  return (
    <main className="login">
      {access === undefined ? (
        "Checking household access…"
      ) : (
        <>
          <h2>
            {access === null
              ? "Household access required"
              : "Could not verify access"}
          </h2>
          <p>
            {access === null
              ? "Ask the household owner to add your verified email under Security."
              : "Check your connection and retry."}
          </p>
          <button onClick={() => location.reload()}>Retry</button>
          <button onClick={() => db.auth.signOut({ scope: "local" })}>
            Sign out
          </button>
        </>
      )}
    </main>
  );
}

export function Members() {
  const [access, set] = useState(),
    [busy, B] = useState(false),
    [error, E] = useState("");
  async function run(target = null, add_access = null) {
    B(true);
    E("");
    try {
      const next = await check(
        db.rpc("household_access", { target, add_access }),
      );
      if (!next) location.reload();
      else set(next);
    } catch {
      E(
        "Could not update household access. Check the verified, allowlisted email and your connection.",
      );
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    run();
  }, []);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {access?.owner && (
        <>
          <h3>Household</h3>
          <p>
            Adding a verified account immediately shares your kitchen, meal
            plans, household notes and shared folders. Private notes outside
            shared folders stay private.
          </p>
          {!access.members.length && <p>Only you have access.</p>}
          {access.members.map((email) => (
            <p key={email}>
              {email}{" "}
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm("Remove household access for " + email + "?"))
                    run(email, false);
                }}
              >
                Remove
              </button>
            </p>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const email = e.currentTarget.elements.member.value.trim();
              if (confirm("Give " + email + " household access now?"))
                run(email, true);
            }}
          >
            <label>
              Member email
              <input name="member" type="email" required />
            </label>
            <button disabled={busy}>Add member</button>
          </form>
        </>
      )}
    </>
  );
}
