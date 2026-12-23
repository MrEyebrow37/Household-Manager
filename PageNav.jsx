import React, { useEffect, useRef, useState } from "react";
import { Menu, Star, ChevronDown } from "lucide-react";

export default function PageNav({ names, icons, current, go, userId }) {
  const storageKey = "hearth-pages-v1:" + userId;
  const [favorites, setFavorites] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved))
        return [...new Set(saved.filter((n) => names.includes(n)))];
    } catch {}
    return ["Groceries", "Pantry", "Notes"];
  });
  const [open, setOpen] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const panel = useRef(null);
  const trigger = useRef(null);
  const shortcuts = useRef(null);
  useEffect(() => {
    const active = shortcuts.current.querySelector("[aria-current]");
    if (active) active.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current, favorites]);
  useEffect(() => {
    if (!open) return;
    function outside(e) {
      if (!panel.current.contains(e.target)) setOpen(false);
    }
    function escape(e) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  function toggle(name) {
    const next = favorites.includes(name)
      ? favorites.filter((n) => n !== name)
      : [...favorites, name];
    setFavorites(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }
  function link(name, shortcut) {
    const i = names.indexOf(name);
    const Icon = icons[i];
    return (
      <button
        key={name}
        aria-label={name}
        title={name}
        aria-current={current === i ? "page" : undefined}
        onClick={() => {
          setOpen(false);
          if (!shortcut) trigger.current.focus();
          go(i);
          if (
            getComputedStyle(trigger.current.closest("nav")).position ===
            "fixed"
          )
            window.scrollTo(0, 0);
        }}
      >
        <Icon />
        <span className="pageText">{name}</span>
      </button>
    );
  }
  return (
    <nav className="pageNav" aria-label="Pages">
      <div ref={panel}>
        <button
          ref={trigger}
          className="pageTrigger"
          aria-expanded={open}
          aria-controls="pageList"
          onClick={() => setOpen(!open)}
        >
          <Menu /> Pages <ChevronDown />
        </button>
        {open && (
          <div className="pageList" id="pageList">
            <h2>All pages</h2>
            <p>Star pages to keep them in the top bar.</p>
            {names.map((name) => {
              const pinned = favorites.includes(name);
              return (
                <div key={name} className="pageChoice">
                  {link(name, false)}
                  <button
                    className="pageStar"
                    aria-label={"Favorite " + name}
                    title={pinned ? "Remove shortcut" : "Add shortcut"}
                    aria-pressed={pinned}
                    onClick={() => toggle(name)}
                  >
                    <Star fill={pinned ? "currentColor" : "none"} />
                  </button>
                </div>
              );
            })}
            {temporary && (
              <p role="status">
                Your browser could only save these shortcuts for this session.
              </p>
            )}
          </div>
        )}
      </div>
      <div ref={shortcuts} className="pageShortcuts">
        {favorites.map((name) => link(name, true))}
      </div>
    </nav>
  );
}
