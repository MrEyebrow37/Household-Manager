import React, { useRef, useState, useEffect } from "react";
import { GripVertical } from "lucide-react";

export function SortTasks({ items, commit, busy, children }) {
  const list = useRef(null),
    drag = useRef(null);
  const [marker, mark] = useState(null);
  const [message, announce] = useState("");
  function move(from, to) {
    if (from === to || to < 0 || to >= items.length || busy) return;
    const next = items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    commit(next);
    announce("Moved to position " + (to + 1) + " of " + items.length);
  }
  function cancel() {
    cancelAnimationFrame(drag.current?.frame);
    drag.current = null;
    mark(null);
  }
  useEffect(() => {
    function escape(e) {
      if (e.key === "Escape" && drag.current) {
        e.preventDefault();
        cancel();
      }
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
      cancelAnimationFrame(drag.current?.frame);
      drag.current = null;
    };
  }, []);
  function update(d) {
    const rows = Array.from(list.current.children);
    let to = 0;
    rows.forEach((row, i) => {
      const rect = row.getBoundingClientRect();
      if (
        i !== d.from &&
        d.y >= rect.top + rect.height * (i < d.from ? 0.65 : 0.35)
      )
        to++;
    });
    if (to !== d.to) {
      d.to = to;
      mark({ from: d.from, to });
    }
  }
  function start(e, from) {
    if (!e.isPrimary || e.button !== 0 || drag.current || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = list.current.closest("dialog");
    const d = { from, to: from, y: e.clientY, id: e.pointerId, items };
    drag.current = d;
    mark({ from, to: from });
    function scroll() {
      if (drag.current !== d) return;
      const { top, bottom } = box?.getBoundingClientRect() || {
        top: 0,
        bottom: innerHeight,
      };
      const dy = d.y < top + 38 ? -7 : d.y > bottom - 38 ? 7 : 0;
      if (dy) {
        (box || window).scrollBy(0, dy);
        update(d);
      }
      d.frame = requestAnimationFrame(scroll);
    }
    d.frame = requestAnimationFrame(scroll);
  }
  function point(e, finish = false) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.items !== items) return cancel();
    d.y = e.clientY;
    update(d);
    if (finish) {
      cancel();
      move(d.from, d.to);
    }
  }
  return (
    <>
      <div ref={list}>
        {items.map((task, i) => (
          <div
            key={i}
            className={
              "taskLine " +
              (marker?.from === i
                ? "picked"
                : marker?.to === i
                  ? marker.from < i
                    ? "dropAfter"
                    : "dropBefore"
                  : "")
            }
          >
            {items.length > 1 && (
              <button
                type="button"
                className="grip"
                aria-disabled={busy}
                aria-label={"Move task " + (i + 1) + " with up or down arrow"}
                title="Drag to reorder or use ↑ and ↓"
                onPointerDown={(e) => start(e, i)}
                onPointerMove={(e) => point(e)}
                onPointerUp={(e) => point(e, true)}
                onPointerCancel={cancel}
                onLostPointerCapture={cancel}
                onKeyDown={(e) => {
                  if (!["ArrowUp", "ArrowDown"].includes(e.key) || busy) return;
                  e.preventDefault();
                  const to = i + (e.key === "ArrowUp" ? -1 : 1);
                  list.current.children[to]?.querySelector(".grip")?.focus();
                  move(i, to);
                }}
              >
                <GripVertical />
              </button>
            )}
            {children(task, i)}
          </div>
        ))}
      </div>
      <div className="moveStatus" role="status">
        {message}
      </div>
    </>
  );
}
