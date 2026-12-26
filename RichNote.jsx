import React, { useState, useRef } from "react";
import { Node, textblockTypeInputRule } from "@tiptap/core";
import {
  useEditor,
  EditorContent,
  NodeViewWrapper,
  NodeViewContent,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  Code,
  Link,
  Undo2,
  Redo2,
  SquareCheck,
  GripVertical,
  Trash2,
  List,
  ListOrdered,
  RemoveFormatting,
  Plus,
} from "lucide-react";
import "./rich-note.css";

function CheckRow({ node, editor, getPos, updateAttributes, deleteNode }) {
  const drag = useRef(null);
  function move(to) {
    const from = getPos(),
      { state, view } = editor;
    if (
      typeof from !== "number" ||
      to == null ||
      to === from ||
      to === from + node.nodeSize
    )
      return;
    const tr = state.tr.delete(from, from + node.nodeSize);
    tr.insert(tr.mapping.map(to), node);
    view.dispatch(tr);
  }
  function finish(e, commit) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);
    d.marker?.classList.remove("dropBefore", "dropAfter");
    if (commit && d.doc === editor.state.doc) move(d.to);
  }
  function start(e) {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const root = editor.view.dom,
      box = root.closest("dialog");
    const d = (drag.current = { doc: editor.state.doc, y: e.clientY });
    function update() {
      if (d !== drag.current || !root.isConnected) return;
      const { top, bottom } = box.getBoundingClientRect();
      if (d.y < top + 70 || d.y > bottom - 35)
        box.scrollBy(0, d.y < top + 70 ? -6 : 6);
      const rows = [...root.children].filter(
        (el) => !el.classList.contains("ProseMirror-widget"),
      );
      let target = rows.findIndex((el) => {
        const r = el.getBoundingClientRect();
        return d.y < r.top + r.height / 2;
      });
      if (target < 0) target = rows.length;
      d.marker?.classList.remove("dropBefore", "dropAfter");
      d.marker = rows[target] || rows.at(-1);
      d.marker?.classList.add(rows[target] ? "dropBefore" : "dropAfter");
      d.to = d.doc.content.size;
      d.doc.forEach((_, pos, i) => {
        if (i === target) d.to = pos;
      });
      d.frame = requestAnimationFrame(update);
    }
    update();
  }
  React.useEffect(() => () => finish(null, false), []);
  return (
    <NodeViewWrapper className="inlineCheck" data-done={!!node.attrs.done}>
      <button
        type="button"
        className="checkGrip"
        contentEditable={false}
        aria-label="Move task"
        title="Drag or use arrow keys"
        onPointerDown={start}
        onPointerMove={(e) => {
          if (drag.current) drag.current.y = e.clientY;
        }}
        onPointerUp={(e) => finish(e, true)}
        onPointerCancel={(e) => finish(e, false)}
        onLostPointerCapture={(e) => finish(e, false)}
        onKeyDown={(e) => {
          if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          const positions = [];
          editor.state.doc.forEach((_, p) => positions.push(p));
          positions.push(editor.state.doc.content.size);
          const i = positions.indexOf(getPos());
          move(positions[i + (e.key === "ArrowUp" ? -1 : 2)]);
        }}
      >
        <GripVertical />
      </button>
      <input
        type="checkbox"
        contentEditable={false}
        aria-label={"Complete " + (node.textContent || "task")}
        checked={!!node.attrs.done}
        onChange={(e) => updateAttributes({ done: e.target.checked })}
      />
      <NodeViewContent className="checkText" />
      <button
        type="button"
        contentEditable={false}
        aria-label="Delete task"
        onClick={() => {
          if (!node.textContent || confirm("Delete this task?")) deleteNode();
        }}
      >
        <Trash2 />
      </button>
    </NodeViewWrapper>
  );
}
const Check = Node.create({
  name: "checkRow",
  group: "block",
  content: "inline*",
  priority: 900,
  addAttributes() {
    return {
      done: {
        default: false,
        keepOnSplit: false,
        parseHTML: (el) => el.getAttribute("done") === "true",
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-check-row]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      { "data-check-row": "", done: String(!!HTMLAttributes.done) },
      0,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CheckRow);
  },
  addInputRules() {
    return [textblockTypeInputRule({ find: /^\[ ?\]\s$/, type: this.type })];
  },
  addKeyboardShortcuts() {
    const normal = () => this.editor.commands.setParagraph();
    return {
      Enter: () => {
        const { $from } = this.editor.state.selection;
        if ($from.parent.type.name !== this.name) return false;
        return $from.parent.content.size
          ? this.editor
              .chain()
              .splitBlock()
              .setNode("checkRow", { done: false })
              .run()
          : normal();
      },
      Backspace: () => {
        const { empty, $from } = this.editor.state.selection;
        return empty &&
          $from.parent.type.name === this.name &&
          !$from.parentOffset
          ? normal()
          : false;
      },
    };
  },
});
function initial(note) {
  if (note.rich_body) return note.rich_body;
  const line = (text, type = "paragraph", attrs) => ({
    type,
    attrs,
    content: text ? [{ type: "text", text }] : [],
  });
  const content = note.content
    ? note.content.split(/\r?\n/).map((t) => line(t))
    : [];
  for (const task of note.checklist || [])
    content.push(line(task.text, "checkRow", { done: !!task.done }));
  return { type: "doc", content: content.length ? content : [line("")] };
}
const blocks = [
  ["Text", "paragraph", (c) => c.clearNodes().setParagraph()],
  ...[1, 2, 3].map((level) => [
    "Heading " + level,
    "heading",
    (c) => c.clearNodes().setHeading({ level }),
    { level },
  ]),
  ["Checkbox", "checkRow", (c) => c.clearNodes().setNode("checkRow")],
  ["Bullet list", "bulletList", (c) => c.toggleBulletList()],
  ["Numbered list", "orderedList", (c) => c.toggleOrderedList()],
  ["Quote", "blockquote", (c) => c.toggleBlockquote()],
  ["Code block", "codeBlock", (c) => c.toggleCodeBlock()],
  ["Divider", "horizontalRule", (c) => c.setHorizontalRule()],
];
function slash(editor) {
  const { empty, $from } = editor.state.selection;
  if (!empty || $from.parent.type.name !== "paragraph") return [];
  const s = $from.parent.textContent;
  if (!s.startsWith("/") || $from.parentOffset !== s.length) return [];
  return blocks.filter(([name]) =>
    name.toLowerCase().includes(s.slice(1).toLowerCase()),
  );
}
function apply(editor, block, remove = false) {
  if (!block) return;
  const { $from } = editor.state.selection;
  const chain = editor.chain().focus();
  if (remove) chain.deleteRange({ from: $from.start(), to: $from.pos });
  block[2](chain).run();
}
const safe = (url) => /^https?:\/\//i.test(url);
export default function RichNote({ note, change }) {
  const [hide, H] = useState(false);
  const hidden = useRef(false);
  const editor = useEditor({
    injectCSS: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          defaultProtocol: "https",
          isAllowedUri: safe,
        },
        trailingNode: false,
      }),
      Highlight,
      Check,
    ],
    content: initial(note),
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": "Note",
        "aria-multiline": "true",
      },
      handleKeyDown(view, e) {
        if (hidden.current || e.isComposing) return false;
        const options = slash(view);
        if (!options.length) return false;
        if (e.key === "Escape") {
          hidden.current = true;
          H(true);
          return true;
        }
        if (e.key === "Enter") {
          apply(editor, options[0], true);
          return true;
        }
        return false;
      },
    },
    onUpdate({ editor }) {
      hidden.current = false;
      H(false);
      const checklist = [],
        lines = [];
      editor.state.doc.forEach((n) => {
        const text = n.textBetween(0, n.content.size, "\n", "\n");
        if (n.type.name === "checkRow")
          checklist.push({ text, done: n.attrs.done });
        else lines.push(text);
      });
      change({
        rich_body: editor.getJSON(),
        content: lines.join("\n"),
        checklist,
      });
    },
  });
  if (!editor) return null;
  const active =
    blocks.slice(1).find((b) => editor.isActive(b[1], b[3])) || blocks[0];
  const choices = hide ? [] : slash(editor);
  function link() {
    const href = prompt(
      "Web address (leave blank to remove)",
      editor.getAttributes("link").href || "",
    );
    if (href === null) return;
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href.trim()) return chain.unsetLink().run();
    let url;
    try {
      url = new URL(/^[a-z]+:/i.test(href) ? href : "https://" + href);
      if (!safe(url.href)) throw Error();
    } catch {
      return alert("Enter an http or https address.");
    }
    if (editor.state.selection.empty && !editor.isActive("link"))
      chain
        .insertContent({
          type: "text",
          text: url.href,
          marks: [{ type: "link", attrs: { href: url.href } }],
        })
        .run();
    else chain.setLink({ href: url.href }).run();
  }
  const href = editor.getAttributes("link").href;
  let total = 0,
    completed = 0;
  editor.state.doc.forEach((n) => {
    if (n.type.name === "checkRow") {
      total++;
      if (n.attrs.done) completed++;
    }
  });
  const tools = [
    [
      "Checkbox",
      SquareCheck,
      "checkRow",
      (c) => c.toggleNode("checkRow", "paragraph"),
    ],
    ["Bullet list", List, "bulletList", (c) => c.toggleBulletList()],
    ["Numbered list", ListOrdered, "orderedList", (c) => c.toggleOrderedList()],
    ["Bold", Bold, "bold", (c) => c.toggleBold()],
    ["Italic", Italic, "italic", (c) => c.toggleItalic()],
    ["Underline", Underline, "underline", (c) => c.toggleUnderline()],
    ["Strikethrough", Strikethrough, "strike", (c) => c.toggleStrike()],
    ["Highlight", Highlighter, "highlight", (c) => c.toggleHighlight()],
    ["Link", Link, "link"],
    ["Inline code", Code, "code", (c) => c.toggleCode()],
    [
      "Clear formatting",
      RemoveFormatting,
      null,
      (c) => c.clearNodes().unsetAllMarks(),
    ],
    ["Undo", Undo2, null, (c) => c.undo()],
    ["Redo", Redo2, null, (c) => c.redo()],
  ];
  return (
    <div className="richNote">
      <div className="noteTools" role="group" aria-label="Formatting">
        <select
          aria-label="Block style"
          value={active[0]}
          onChange={(e) =>
            apply(
              editor,
              blocks.find((b) => b[0] === e.target.value),
            )
          }
        >
          {blocks.map(([name]) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        {tools.map(([name, Icon, mark, command]) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={mark ? editor.isActive(mark) : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              command ? command(editor.chain().focus()).run() : link()
            }
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
      {choices.length > 0 && (
        <div className="slashChoices">
          {choices.map((b) => (
            <button
              type="button"
              key={b[0]}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => apply(editor, b, true)}
            >
              {b[0]}
            </button>
          ))}
        </div>
      )}
      {safe(href) && (
        <a
          className="visitLink"
          href={href}
          target="_blank"
          rel="noreferrer noopener"
        >
          Open {href} ↗
        </a>
      )}
      <EditorContent editor={editor} />
      {total > 0 && (
        <small>
          {completed} of {total} complete
        </small>
      )}
      <div className="noteHelp">
        <button
          type="button"
          onClick={() =>
            editor
              .chain()
              .focus("end")
              .insertContentAt(editor.state.doc.content.size, {
                type: "checkRow",
              })
              .run()
          }
        >
          <Plus size={16} />
          Add task
        </button>
        <small>
          Type / on a new line for blocks. Press Enter twice to leave a list.
        </small>
      </div>
    </div>
  );
}
