import React, { useState, useEffect } from "react";
import { db, check, selectedHome } from "./data";

function switchTo(id) {
  sessionStorage.setItem("hearth-home", id);
  location.reload();
}
function Homes({ access }) {
  const [busy, B] = useState(false),
    [error, E] = useState("");
  const current = access.homes.find((h) => h.id === access.id);
  return (
    <>
      <h3>
        {current ? "Current household · " + current.name : "Choose a household"}
      </h3>
      {!access.homes.length && (
        <p>
          Create a private household or ask an owner to add your verified email.
        </p>
      )}
      {access.homes
        .filter((h) => h.id !== access.id)
        .map((h) => (
          <p key={h.id}>
            <button disabled={busy} onClick={() => switchTo(h.id)}>
              Open {h.name} · {h.owner ? "Owner" : "Member"} ·{" "}
              {h.id.slice(0, 6)}
            </button>
          </p>
        ))}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const title = e.currentTarget.elements.homeName.value.trim();
          if (!title || busy) return;
          B(true);
          E("");
          try {
            switchTo(await check(db.rpc("create_household", { title })));
          } catch {
            E(
              "Could not create household. Refresh to check your households before retrying.",
            );
            B(false);
          }
        }}
      >
        <label>
          New household name
          <input name="homeName" required maxLength={60} pattern=".*\S.*" />
        </label>
        <button disabled={busy}>Create private household</button>
      </form>
      <small>New households start empty. Switching reloads the app.</small>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function Household({ children }) {
  const [access, set] = useState();
  useEffect(() => {
    let live = true,
      version = 0;
    async function refresh() {
      const v = ++version;
      try {
        const result = await check(db.rpc("household_access"));
        if (!live || v !== version) return;
        if (result?.id && result.id !== selectedHome) return set(false);
        if (
          selectedHome === "pick" &&
          result?.homes?.length === 1 &&
          !result.id
        )
          return switchTo(result.homes[0].id);
        set(result?.homes ? result : false);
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
  if (access?.id) {
    const current = access.homes.find((h) => h.id === access.id);
    return (
      <>
        {current && access.homes.length > 1 && (
          <div
            style={{
              textAlign: "center",
              padding: "6px 12px",
              background: "#e7eee6",
              overflowWrap: "anywhere",
            }}
          >
            <small>
              Household · <strong>{current.name}</strong> ·{" "}
              {current.id.slice(0, 6)} · Switch in Security
            </small>
          </div>
        )}
        {children}
      </>
    );
  }
  if (access)
    return (
      <main className="login">
        <Homes access={access} />
        <button onClick={() => location.reload()}>Refresh</button>
        <button onClick={() => db.auth.signOut({ scope: "local" })}>
          Sign out
        </button>
      </main>
    );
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
      if (!next?.id || next.id !== selectedHome) location.reload();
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
      {access?.homes && <Homes access={access} />}
      {access?.owner && (
        <>
          <h3>
            Members of {access.homes.find((h) => h.id === access.id)?.name}
          </h3>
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
