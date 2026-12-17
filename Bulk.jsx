import React, { useState, useEffect } from "react";
import { Trash2 } from "lucide-react";

export function useBulk(rows, scope, busy, remove, notes = false) {
  const [ids, set] = useState(null);
  useEffect(() => set(null), [scope]);
  const active = ids !== null && rows.length > 0;
  const picked = rows.filter((row) => ids?.has(row.id));
  function toggle(id) {
    const next = new Set(ids);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    set(next);
  }
  const all = picked.length === rows.length;
  function submit() {
    const count = picked.length;
    const noun = notes ? "note" : "grocery item";
    const label = count + " " + noun + (count === 1 ? "" : "s");
    if (
      confirm(
        notes
          ? "Move " + label + " to Trash for 30 days?"
          : "Permanently delete " + label + " from the shared list?",
      )
    ) {
      set(null);
      remove(picked);
    }
  }
  const bar = rows.length > 0 && (
    <div className={active ? "bulk selecting" : "bulk"}>
      {active ? (
        <>
          <button
            disabled={busy}
            onClick={() =>
              set(all ? new Set() : new Set(rows.map((x) => x.id)))
            }
          >
            {all ? "Clear selection" : "Select all"}
          </button>
          <button
            className="bulkDelete"
            disabled={busy || !picked.length}
            onClick={submit}
          >
            <Trash2 />
            Delete ({picked.length})
          </button>
          <button disabled={busy} onClick={() => set(null)}>
            Cancel
          </button>
        </>
      ) : (
        <button disabled={busy} onClick={() => set(new Set())}>
          Select
        </button>
      )}
    </div>
  );
  return {
    active,
    bar,
    toggle,
    box: (id, name) => (
      <label className="pick">
        <input
          type="checkbox"
          aria-label={"Select " + name}
          checked={!!ids?.has(id)}
          disabled={busy}
          onChange={() => toggle(id)}
        />
      </label>
    ),
  };
}
