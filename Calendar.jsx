import React, { useState, useEffect, useRef } from "react";
import { db, check, selectedHome } from "./data";

const result = new URLSearchParams(location.search).get("calendar");
const messages = {
  config: "Calendar credentials are missing in Vercel.",
  reconnect: "Google access expired. The household owner can reconnect here.",
  access: "Only the household owner can manage this connection.",
  sync: "Calendar sync failed. Retry here. Your meal plan is saved separately.",
};
export default function Calendar() {
  const [info, set] = useState(null),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [count, C] = useState(null);
  const queue = useRef(Promise.resolve());
  function run(action) {
    queue.current = queue.current.then(async () => {
      B(true);
      E("");
      try {
        const { session } = await check(db.auth.getSession());
        const r = await fetch("/api/google/calendar", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + session.access_token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ home: selectedHome, action }),
        });
        const next = await r.json();
        if (!r.ok) throw new Error(next.error);
        if (next.url) {
          location.assign(next.url);
          return;
        }
        set(next);
        C(next.count ?? null);
        if (result === "failed" && action === "status")
          E("Google connection was cancelled or failed. Try connecting again.");
      } catch (e) {
        E(messages[e.message] || messages.sync);
      } finally {
        B(false);
      }
    });
  }
  useEffect(() => {
    if (result) history.replaceState(null, "", "/?planner=1");
    run("status");
    const sync = () => run("sync");
    window.addEventListener("meal-saved", sync);
    return () => window.removeEventListener("meal-saved", sync);
  }, []);
  const once = useRef(false);
  useEffect(() => {
    if (info?.connected && !once.current) {
      once.current = true;
      run("sync");
    }
  }, [info]);
  if (!db) return null;
  return (
    <details open={!!error || !!result || undefined} className="googlePanel">
      <summary>
        Google Calendar ·{" "}
        {busy
          ? "Working…"
          : error
            ? "Needs attention"
            : info?.connected
              ? "Connected"
              : "Connect"}
      </summary>
      {error && <p role="alert">{error}</p>}
      {!info && error && (
        <button disabled={busy} onClick={() => run("status")}>
          Retry
        </button>
      )}
      {info && (
        <>
          <p>
            One-way sync to a separate Meal Plan calendar. Anyone with calendar
            access can see meal names, ingredients and instructions. Edit meals
            here. Sync runs when you open the planner or save a meal.
          </p>
          {info.connected && (
            <>
              <p role="status">
                {count != null ? count + " meals synced." : "Connected"}
              </p>
              <button disabled={busy} onClick={() => run("sync")}>
                Sync now
              </button>{" "}
            </>
          )}
          {info.owner ? (
            <>
              <button disabled={busy} onClick={() => run("connect")}>
                {info.connected ? "Reconnect" : "Connect Google Calendar"}
              </button>{" "}
              {info.connected && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Stop syncing and forget this connection? Existing Google events will remain. You can revoke access in your Google Account.",
                      )
                    )
                      run("disconnect");
                  }}
                >
                  Disconnect
                </button>
              )}
            </>
          ) : (
            <small>The household owner manages this connection.</small>
          )}
        </>
      )}
    </details>
  );
}
