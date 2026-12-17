import { useBulk } from "./Bulk";
import React, { useState, useEffect, useRef } from "react";
import {
  Folder,
  FolderPlus,
  Pin,
  Trash2,
  Plus,
  X,
  Users,
  RotateCcw,
  Pencil,
  NotebookPen,
} from "lucide-react";
import { db, check, persistNote, persistFolder } from "./data";
import { SortTasks } from "./SortTasks";
import "./notes.css";

function Modal({ close, children }) {
  return (
    <dialog
      className="noteDialog"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}
function Tasks({ items = [], change, editing = false, busy = false }) {
  const [expanded, expand] = useState(false);
  function group(done) {
    const subset = items.filter((t) => !!t.done === done);
    return (
      <SortTasks
        items={subset}
        busy={busy}
        commit={(ordered) => {
          let j = 0;
          change(items.map((t) => (!!t.done === done ? ordered[j++] : t)));
        }}
      >
        {(t, i) => {
          const index = items.indexOf(t);
          const patch = (value) =>
            change(items.map((a, j) => (index === j ? { ...a, ...value } : a)));
          const box = (
            <input
              type="checkbox"
              disabled={busy}
              aria-label={editing ? "Complete task " + (i + 1) : undefined}
              checked={!!t.done}
              onChange={() => patch({ done: !done })}
            />
          );
          return (
            <section>
              {editing ? (
                <>
                  {box}
                  <input
                    placeholder="Task"
                    aria-label={"Task " + (i + 1)}
                    value={t.text}
                    onChange={(e) => patch({ text: e.target.value })}
                  />
                </>
              ) : (
                <label>
                  {box}
                  {done ? <s>{t.text}</s> : t.text}
                </label>
              )}
              <button
                type="button"
                disabled={busy}
                aria-label={"Delete task " + t.text}
                onClick={() => {
                  if (!t.text || confirm("Delete this task?"))
                    change(items.filter((_, j) => j !== index));
                }}
              >
                <Trash2 />
              </button>
            </section>
          );
        }}
      </SortTasks>
    );
  }
  const count = items.filter((x) => x.done).length;
  return (
    <div className="tasks">
      {items.length > 0 && (
        <small>
          {count} of {items.length} complete
        </small>
      )}
      {group(false)}
      {editing && (
        <button
          type="button"
          onClick={() => change([...items, { text: "", done: false }])}
        >
          <Plus />
          Add task
        </button>
      )}
      {count > 0 && (
        <>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? "▾" : "▸"} Completed ({count})
          </button>
          {expanded && group(true)}
        </>
      )}
    </div>
  );
}

function NoteEditor({ note, user, folders, shared, path, close }) {
  const owner = note.user_id === user.id;
  const [draft, set] = useState({
    ...note,
  });
  const [people, peopleSet] = useState([]),
    [status, statusSet] = useState(""),
    [failure, fail] = useState("");
  const current = useRef(note),
    pending = useRef({}),
    saving = useRef(null),
    timer = useRef(),
    leaving = useRef(false);
  useEffect(() => {
    if (db)
      check(db.rpc("note_recipients"))
        .then(peopleSet)
        .catch(() => fail("Could not load household members."));
    else peopleSet(["alex@example.com"]);
    const warn = (e) => {
      if (saving.current || Object.keys(pending.current).length) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const hide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  function flush() {
    clearTimeout(timer.current);
    if (saving.current) return saving.current;
    if (!Object.keys(pending.current).length) return Promise.resolve(true);
    const execute = async () => {
      while (Object.keys(pending.current).length) {
        const patch = pending.current;
        pending.current = {};
        const n = current.current;
        const payload = { ...patch };
        if (payload.checklist)
          payload.checklist = payload.checklist.filter((t) => t.text.trim());
        if (!n.id) {
          payload.user_id = n.user_id;
          if (!("folder_id" in payload)) payload.folder_id = n.folder_id;
          if (
            !payload.title?.trim() &&
            !payload.content?.trim() &&
            !payload.checklist?.length
          ) {
            pending.current = patch;
            statusSet("Empty draft");
            return true;
          }
        }
        try {
          statusSet("Saving…");
          current.current = await persistNote(n.id, payload, n.updated_at);
          fail("");
          statusSet("Saved");
        } catch (e) {
          pending.current = { ...patch, ...pending.current };
          fail(e.message);
          statusSet("Not saved");
          return false;
        }
      }
      return true;
    };
    saving.current = execute().finally(() => {
      saving.current = null;
    });
    return saving.current;
  }
  function change(patch) {
    if (leaving.current) return;
    set((d) => ({ ...d, ...patch }));
    Object.assign(pending.current, patch);
    statusSet("Unsaved changes");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 650);
  }
  async function finish() {
    if (leaving.current) return;
    leaving.current = true;
    if (await flush()) close(current.current);
    else leaving.current = false;
  }
  const inherited = shared(draft.folder_id);
  return (
    <Modal close={finish}>
      <section>
        <h2>{note.id ? "Edit note" : "Add note"}</h2>
        <small role="status">{status}</small>
        <button onClick={finish} aria-label="Close">
          <X />
        </button>
        {inherited && (
          <small>
            <Users />
            Shared with household through {path(draft.folder_id)}
          </small>
        )}
      </section>
      <label>
        Title
        <input
          name="title"
          autoFocus
          placeholder="Untitled"
          value={draft.title || ""}
          onChange={(e) => change({ title: e.target.value })}
        />
      </label>
      <label>
        Note
        <textarea
          name="body"
          rows={4}
          value={draft.content || ""}
          onChange={(e) => change({ content: e.target.value })}
        />
      </label>
      <Tasks
        editing
        items={draft.checklist}
        change={(checklist) => change({ checklist })}
      />
      {owner ? (
        <>
          <label>
            Folder
            <select
              name="folder"
              value={draft.folder_id || ""}
              onChange={(e) => {
                const id = e.target.value || null;
                if (
                  shared(id) &&
                  !inherited &&
                  !draft.is_shared &&
                  !confirm(
                    "Move into a shared folder? Everyone in your household will be able to read and edit this note.",
                  )
                )
                  return;
                change({ folder_id: id });
              }}
            >
              <option value="">Unfiled</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {path(f.id)}
                </option>
              ))}
            </select>
          </label>
          {inherited && (
            <p>
              Everyone in the household can edit this note through its folder.
              Direct sharing also applies if you move it out.
            </p>
          )}
          <label>
            {inherited ? "Direct sharing" : "Share with"}
            <select
              name="share"
              value={
                draft.shared_email ||
                (draft.is_shared ? "household" : "private")
              }
              onChange={(e) =>
                change({
                  is_shared: e.target.value === "household",
                  shared_email: e.target.value.includes("@")
                    ? e.target.value
                    : null,
                })
              }
            >
              <option value="private">
                {inherited ? "No additional sharing" : "Only me"}
              </option>
              <option value="household">Entire household</option>
              {[
                ...new Set([draft.shared_email, ...people].filter(Boolean)),
              ].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <small>
          Shared with you · Only the owner can move or share this note.
        </small>
      )}
      {failure && (
        <>
          <p role="alert">{failure}</p>
          <button
            onClick={() => {
              if (confirm("Discard unsaved changes?")) close(current.current);
            }}
          >
            Discard unsaved changes
          </button>
        </>
      )}
      <button className="green" onClick={finish}>
        Save note
      </button>
    </Modal>
  );
}

export default function Notes({ notes, folders, user, refresh, error }) {
  const [selected, choose] = useState("home"),
    [query, Q] = useState(""),
    [edit, E] = useState(null),
    [folder, F] = useState(null),
    [busy, B] = useState(false),
    [msg, M] = useState("");
  const byId = new Map(folders.map((f) => [f.id, f]));
  const own = folders.filter((f) => f.user_id === user.id);
  function lineage(id) {
    const result = [];
    while (byId.has(id) && !result.includes(byId.get(id))) {
      const f = byId.get(id);
      result.unshift(f);
      id = f.parent_id;
    }
    return result;
  }
  const shared = (id) => lineage(id).some((f) => f.shared);
  const path = (id) =>
    lineage(id)
      .map((f) => f.name)
      .join(" / ");
  const sorted = [...folders].sort((a, b) =>
    path(a.id).localeCompare(path(b.id)),
  );
  const active = byId.get(selected);
  const trash = selected === "trash";
  const visible = notes.filter((n) =>
    n.deleted_at ? Date.now() - Date.parse(n.deleted_at) < 2592000000 : true,
  );
  function belongs(n, id) {
    if (n.deleted_at) return id === "trash";
    return (
      id === "all" ||
      (id === "free" && !byId.has(n.folder_id)) ||
      lineage(n.folder_id).some((f) => f.id === id)
    );
  }
  const children = sorted.filter(
    (f) =>
      (active
        ? f.parent_id === selected
        : selected === "home" && !byId.has(f.parent_id)) &&
      f.name.toLowerCase().includes(query.toLowerCase()),
  );
  const rows = visible
    .filter(
      (n) =>
        (selected === "home"
          ? belongs(n, query ? "all" : "free")
          : active && !query
            ? !n.deleted_at && n.folder_id === selected
            : belongs(n, selected)) &&
        [n.title, n.content, ...(n.checklist || []).map((t) => t.text)]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) ||
        (b.updated_at || "").localeCompare(a.updated_at || ""),
    );
  const bulk = useBulk(
    rows.filter((n) => !trash && n.user_id === user.id),
    JSON.stringify([selected, query]),
    busy,
    (items) =>
      run(async () => {
        const deleted_at = new Date().toISOString();
        try {
          for (const n of items)
            await persistNote(n.id, { deleted_at }, n.updated_at);
        } catch (e) {
          await refresh();
          throw e;
        }
      }),
    true,
  );
  function select(id) {
    choose(id);
    Q("");
    M("");
  }
  async function run(fn) {
    if (busy) return;
    B(true);
    M("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      M(e.code === "23505" ? "That folder already exists here." : e.message);
    } finally {
      B(false);
    }
  }
  function patch(n, data) {
    run(() => persistNote(n.id, data, n.updated_at));
  }
  function entry(id, label, icon) {
    return (
      <button
        key={id}
        aria-pressed={id === selected}
        onClick={() => select(id)}
      >
        {icon}
        {label}
        <small>{visible.filter((n) => belongs(n, id)).length}</small>
      </button>
    );
  }
  return (
    <main className="notebook">
      <section className="heading">
        <h1>Notes</h1>
        <button
          className="green"
          disabled={busy}
          onClick={() =>
            E({
              user_id: user.id,
              folder_id: active?.user_id === user.id ? active.id : null,
            })
          }
        >
          <Plus />
          Add note
        </button>
      </section>
      <div className="noteLayout">
        <aside>
          <button
            onClick={() =>
              F({ parent_id: active?.user_id === user.id ? active.id : null })
            }
          >
            <FolderPlus />
            New folder
          </button>
          <button
            aria-pressed={selected === "home"}
            onClick={() => select("home")}
          >
            <Folder />
            Home
          </button>
          {entry("all", "All notes", <NotebookPen />)}
          {entry("trash", "Trash", <Trash2 />)}
        </aside>
        <div className="noteBody">
          <section>
            <input
              placeholder="Search notes"
              aria-label="Search notes"
              value={query}
              onChange={(e) => Q(e.target.value)}
            />
          </section>
          {active && (
            <section>
              <button
                onClick={() =>
                  select(byId.has(active.parent_id) ? active.parent_id : "home")
                }
              >
                ← Back
              </button>
              <b>
                {path(selected)}
                {shared(selected) ? " · Shared" : ""}
              </b>
              {active.user_id === user.id && (
                <button onClick={() => F(active)}>
                  <Pencil />
                  Edit folder
                </button>
              )}
            </section>
          )}
          {trash && (
            <p>
              Notes stay here for 30 days. Restoring a note also restores its
              sharing settings.
            </p>
          )}
          {(error || msg) && <p role="alert">{msg || error}</p>}
          {bulk.bar}
          {(rows.length > 0 || children.length > 0) && (
            <ul className="titleRows">
              {children.map((f) => (
                <li key={f.id}>
                  <button className="folderRow" onClick={() => select(f.id)}>
                    <Folder />
                    {f.name}
                    {shared(f.id) && <Users />}
                    <small>
                      {visible.filter((n) => belongs(n, f.id)).length}
                    </small>
                    ›
                  </button>
                </li>
              ))}
              {rows.map((n) => {
                const title = n.title?.trim() || "Untitled";
                const pin = n.pinned ? "Unpin" : "Pin";
                return (
                  <li key={n.id} aria-label={title}>
                    {bulk.active &&
                      !trash &&
                      n.user_id === user.id &&
                      bulk.box(n.id, title)}
                    {trash ? (
                      <>
                        <div className="titleText">
                          {title}
                          <small>
                            Expires{" "}
                            {new Date(
                              Date.parse(n.deleted_at) + 2592000000,
                            ).toLocaleDateString()}
                          </small>
                        </div>
                        <button
                          disabled={busy}
                          onClick={() => patch(n, { deleted_at: null })}
                        >
                          <RotateCcw />
                          Restore
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          className="titleText"
                          title={title}
                          disabled={busy}
                          onClick={() =>
                            bulk.active && n.user_id === user.id
                              ? bulk.toggle(n.id)
                              : E(n)
                          }
                        >
                          {title}
                        </button>
                        {!bulk.active && n.user_id === user.id && (
                          <>
                            <button
                              title={pin}
                              aria-label={pin}
                              aria-pressed={!!n.pinned}
                              disabled={busy}
                              onClick={() => patch(n, { pinned: !n.pinned })}
                            >
                              <Pin fill={n.pinned ? "currentColor" : "none"} />
                            </button>
                            <button
                              className="discard"
                              title="Move to Trash"
                              aria-label="Trash note"
                              disabled={busy}
                              onClick={() => {
                                if (
                                  confirm(
                                    "Move “" +
                                      title +
                                      "” to Trash for 30 days?",
                                  )
                                )
                                  patch(n, {
                                    deleted_at: new Date().toISOString(),
                                  });
                              }}
                            >
                              <Trash2 />
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!rows.length && !children.length && (
            <p>
              {query
                ? "No matches."
                : trash
                  ? "Trash is empty."
                  : "No notes here yet."}
            </p>
          )}
        </div>
      </div>
      {edit && (
        <NoteEditor
          {...{ user, shared, path }}
          folders={own}
          note={edit}
          close={(n) => {
            E(null);
            if (
              selected !== "all" &&
              (active?.id || null) !== (n.folder_id || null)
            )
              select(byId.has(n.folder_id) ? n.folder_id : "home");
            Q("");
            refresh();
          }}
        />
      )}
      {folder && (
        <Modal close={() => F(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = e.target.elements.folderName.value.trim();
              if (!name) return;
              if (
                folder.shared &&
                !shared(folder.id) &&
                !shared(folder.parent_id) &&
                !confirm(
                  "Share this folder and all nested notes with your entire household, including private notes?",
                )
              )
                return;
              run(async () => {
                const row = await persistFolder(folder.id, {
                  name,
                  shared: !!folder.shared,
                  ...(!folder.id ? { parent_id: folder.parent_id } : {}),
                });
                F(null);
                select(row.id);
              });
            }}
          >
            <section>
              <h2>{folder.id ? "Edit folder" : "New folder"}</h2>
              <button type="button" aria-label="Close" onClick={() => F(null)}>
                <X />
              </button>
            </section>
            <label>
              Folder name
              <input
                name="folderName"
                required
                maxLength={100}
                autoFocus
                defaultValue={folder.name}
              />
            </label>
            {!folder.id && (
              <label>
                Parent folder
                <select
                  value={folder.parent_id || ""}
                  onChange={(e) =>
                    F({ ...folder, parent_id: e.target.value || null })
                  }
                >
                  <option value="">Top level</option>
                  {own.map((f) => (
                    <option key={f.id} value={f.id}>
                      {path(f.id)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {shared(folder.parent_id) ? (
              <p>Shared through the parent folder.</p>
            ) : (
              <label>
                <input
                  type="checkbox"
                  checked={!!folder.shared}
                  onChange={(e) => F({ ...folder, shared: e.target.checked })}
                />{" "}
                Share with household
              </label>
            )}
            <small>
              Household members can read and edit all notes in shared folders
              and subfolders. Direct note shares remain in effect separately.
            </small>
            {folder.id &&
              (folders.some((f) => f.parent_id === folder.id) ? (
                <small>Delete subfolders first to remove this folder.</small>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Delete this folder? Notes move to Unfiled and lose folder sharing.",
                      )
                    )
                      run(async () => {
                        await persistFolder(folder.id, null);
                        F(null);
                        select("home");
                      });
                  }}
                >
                  Delete folder
                </button>
              ))}
            {msg && <p role="alert">{msg}</p>}
            <button className="green" disabled={busy}>
              Save folder
            </button>
          </form>
        </Modal>
      )}
    </main>
  );
}
