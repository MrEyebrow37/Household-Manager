import {Members} from "./Household";
import React, { useState, useEffect, useRef } from "react";
import { Fingerprint, ShieldCheck, X } from "lucide-react";
import { db, check } from "./data";

const site = "https://mulberryhouseholdmanager.vercel.app";
const here = location.origin === site;
const supported = window.isSecureContext && !!window.PublicKeyCredential;

export function PasskeyLogin() {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  if (!here)
    return (
      <p>
        <a href={site}>Open Mulberry for passkey sign-in</a>
      </p>
    );
  if (!supported) return <p>Passkeys are unavailable in this browser.</p>;
  async function login() {
    setBusy(true);
    setMessage("");
    try {
      await check(db.auth.signInWithPasskey());
    } catch {
      setMessage(
        "Passkey sign-in didn’t finish. Try again or use your email link.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="green keyLogin" disabled={busy} onClick={login}>
        <Fingerprint />
        {busy ? "Waiting for your device…" : "Sign in with a passkey"}
      </button>
      {message && <p role="alert">{message}</p>}
    </>
  );
}

export function Security({ user }) {
  const dialog = useRef(null);
  const [keys, setKeys] = useState([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function run(action, success) {
    setBusy(true);
    setMessage("");
    try {
      if (action) {
        await check(action());
        setMessage(success);
      }
      setKeys(await check(db.auth.passkey.list()));
    } catch (e) {
      setMessage(
        e.name === "AbortError" || e.name === "NotAllowedError"
          ? "Passkey request canceled."
          : "Couldn’t finish this request. Sign in again and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        aria-label="Security"
        title="Account security"
        onClick={() => {
          dialog.current.showModal();
          if (here) run();
        }}
      >
        <ShieldCheck />
        Security
      </button>
      <dialog ref={dialog} className="security">
        <section>
          <h2>Account security</h2>
          <button aria-label="Close" onClick={() => dialog.current.close()}>
            <X />
          </button>
        </section>
        <p>{user.email}</p>
        <Members />
        <h3>Passkeys</h3>
        {!here ? (
          <a href={site}>Manage passkeys on Mulberry</a>
        ) : (
          <>
            <p>
              Use your device’s face recognition, fingerprint, PIN or security
              key. Only add a passkey on a device you trust.
            </p>
            {supported ? (
              <button
                className="green"
                disabled={busy}
                onClick={() =>
                  run(
                    () => db.auth.registerPasskey(),
                    "Passkey added. You can now use it to sign in.",
                  )
                }
              >
                <Fingerprint />
                Add passkey
              </button>
            ) : (
              <p>This browser cannot create passkeys.</p>
            )}
            <p role="status">{busy ? "Waiting for confirmation…" : message}</p>
            {keys.map((k, i) => {
              const label = k.friendly_name || "Passkey " + (i + 1);
              return (
                <article key={k.id}>
                  <b>{label}</b>
                  <small>Added {new Date(k.created_at).toLocaleString()}</small>
                  <section>
                    <button
                      disabled={busy}
                      onClick={() => {
                        const name = prompt("Name this passkey", label)?.trim();
                        if (name && name.length <= 120)
                          run(
                            () =>
                              db.auth.passkey.update({
                                passkeyId: k.id,
                                friendlyName: name,
                              }),
                            "Passkey renamed.",
                          );
                        else if (name) setMessage("Use up to 120 characters.");
                      }}
                    >
                      Rename
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            "Remove " +
                              label +
                              " from this account? This won’t delete the copy in your password manager. Email sign-in will remain available.",
                          )
                        )
                          run(
                            () => db.auth.passkey.delete({ passkeyId: k.id }),
                            "Passkey removed.",
                          );
                      }}
                    >
                      Remove
                    </button>
                  </section>
                </article>
              );
            })}
          </>
        )}
        <small>
          Email sign-in remains available. This browser signs out after 15
          minutes of inactivity. Save changes before stepping away.
        </small>
      </dialog>
    </>
  );
}

const idleMs = 15 * 60 * 1000;
export function Session({ user, children }) {
  const key = "hearth-activity-" + user.activityId;
  const expired = () =>
    Date.now() - Number(localStorage.getItem(key) || Date.now()) >= idleMs;
  const [locked, lock] = useState(expired);
  useEffect(() => {
    if (locked) {
      db.auth.signOut({ scope: "local" }).then(({ error }) => {
        if (!error) localStorage.removeItem(key);
      });
      return;
    }
    function test(event) {
      if (expired()) {
        lock(true);
        return;
      }
      if (event?.isTrusted && event.type !== "visibilitychange")
        localStorage.setItem(key, String(Date.now()));
    }
    if (!localStorage.getItem(key))
      localStorage.setItem(key, String(Date.now()));
    const events = [
      "keydown",
      "pointerdown",
      "touchstart",
      "wheel",
      "visibilitychange",
    ];
    events.forEach((e) => document.addEventListener(e, test, true));
    const timer = setInterval(test, 5000);
    return () => {
      clearInterval(timer);
      events.forEach((e) => document.removeEventListener(e, test, true));
    };
  }, [locked, key]);
  if (locked)
    return (
      <main className="login">
        Session locked after inactivity.{" "}
        <button onClick={() => location.reload()}>Retry sign-out</button>
      </main>
    );
  return children;
}
