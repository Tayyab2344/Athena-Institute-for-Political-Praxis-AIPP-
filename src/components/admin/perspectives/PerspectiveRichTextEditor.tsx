"use client";

import { useEffect, useState, useCallback } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading2,
  Heading3,
  Heading4,
  List,
  ListOrdered,
  Quote,
  Code,
  Minus,
  Undo,
  Redo,
  Link as LinkIcon,
  Unlink,
  Check,
  X
} from "lucide-react";

interface PerspectiveRichTextEditorProps {
  value?: unknown;
  onChange: (json: Record<string, unknown>, html: string) => void;
  onSelectionTextChange?: (selectedText: string) => void;
  pendingSelectionReplacement?: { token: number; html: string } | null;
  placeholder?: string;
  editable?: boolean;
}

const DEFAULT_DOC = {
  type: "doc",
  content: [
    {
      type: "paragraph"
    }
  ]
};

function safeInitialDoc(val: unknown): Record<string, unknown> {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    const obj = val as Record<string, unknown>;
    if (obj.type === "doc" && Array.isArray(obj.content)) {
      return obj;
    }
  }
  return DEFAULT_DOC;
}

export default function PerspectiveRichTextEditor({
  value,
  onChange,
  onSelectionTextChange,
  pendingSelectionReplacement,
  editable = true
}: PerspectiveRichTextEditorProps) {
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [2, 3, 4]
        }
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          target: "_blank",
          rel: "noopener noreferrer"
        }
      })
    ],
    content: safeInitialDoc(value),
    editable,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getJSON() as Record<string, unknown>, ed.getHTML());
    },
    onSelectionUpdate: ({ editor: ed }) => {
      if (!onSelectionTextChange) return;
      const { from, to } = ed.state.selection;
      const selected = from !== to ? ed.state.doc.textBetween(from, to, " ").trim() : "";
      onSelectionTextChange(selected);
    }
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed || !pendingSelectionReplacement) return;
    const { from, to } = editor.state.selection;
    if (from !== to) {
      editor
        .chain()
        .focus()
        .insertContentAt({ from, to }, pendingSelectionReplacement.html)
        .run();
    }
  }, [editor, pendingSelectionReplacement]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (value && typeof value === "object") {
      const currentJson = JSON.stringify(editor.getJSON());
      const incomingJson = JSON.stringify(value);
      if (currentJson !== incomingJson) {
        editor.commands.setContent(safeInitialDoc(value));
      }
    }
  }, [editor, value]);

  const handleApplyLink = useCallback(() => {
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setShowLinkInput(false);
      return;
    }
    const safeUrl = trimmed.startsWith("http:") || trimmed.startsWith("https:") || trimmed.startsWith("mailto:") || trimmed.startsWith("/")
      ? trimmed
      : `https://${trimmed}`;
    editor.chain().focus().extendMarkRange("link").setLink({ href: safeUrl }).run();
    setShowLinkInput(false);
    setLinkUrl("");
  }, [editor, linkUrl]);

  const handleOpenLinkModal = useCallback(() => {
    if (!editor) return;
    if (editor.isActive("link")) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const prevUrl = editor.getAttributes("link").href || "";
    setLinkUrl(prevUrl);
    setShowLinkInput(true);
  }, [editor]);

  if (!editor) {
    return (
      <div className="border border-[#D9DEE2] rounded-xl bg-white p-6 min-h-[360px] flex items-center justify-center text-sm font-sans text-[#64717C]">
        Loading editorial editor...
      </div>
    );
  }

  return (
    <div className="border border-[#D9DEE2] rounded-xl bg-white overflow-hidden shadow-xs focus-within:border-[#B09C4B] transition-colors">
      <div className="flex flex-wrap items-center gap-1 p-2 bg-[#F7F7F7] border-b border-[#D9DEE2]">
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`p-1.5 rounded-md text-xs font-serif font-semibold transition-colors ${
            editor.isActive("heading", { level: 2 })
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Heading 2"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className={`p-1.5 rounded-md text-xs font-serif font-semibold transition-colors ${
            editor.isActive("heading", { level: 3 })
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Heading 3"
        >
          <Heading3 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 4 }).run()}
          className={`p-1.5 rounded-md text-xs font-serif font-semibold transition-colors ${
            editor.isActive("heading", { level: 4 })
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Heading 4"
        >
          <Heading4 className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("bold")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Bold (Ctrl+B)"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("italic")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Italic (Ctrl+I)"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("underline")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Underline (Ctrl+U)"
        >
          <UnderlineIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("strike")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Strikethrough"
        >
          <Strikethrough className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("bulletList")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Bullet List"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("orderedList")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Numbered List"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("blockquote")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Blockquote"
        >
          <Quote className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("codeBlock")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title="Code Block"
        >
          <Code className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          className="p-1.5 rounded-md text-[#081D2E] hover:bg-white/80 transition-colors"
          title="Horizontal Rule"
        >
          <Minus className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={handleOpenLinkModal}
          className={`p-1.5 rounded-md transition-colors ${
            editor.isActive("link")
              ? "bg-[#0D2C49] text-white"
              : "text-[#081D2E] hover:bg-white/80"
          }`}
          title={editor.isActive("link") ? "Remove Link" : "Insert Link"}
        >
          {editor.isActive("link") ? (
            <Unlink className="w-4 h-4" />
          ) : (
            <LinkIcon className="w-4 h-4" />
          )}
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          className="p-1.5 rounded-md text-[#081D2E] hover:bg-white/80 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
          title="Undo (Ctrl+Z)"
        >
          <Undo className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          className="p-1.5 rounded-md text-[#081D2E] hover:bg-white/80 disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
          title="Redo (Ctrl+Y)"
        >
          <Redo className="w-4 h-4" />
        </button>
      </div>

      {showLinkInput && (
        <div className="p-2.5 bg-amber-50/70 border-b border-[#D9DEE2] flex items-center gap-2">
          <LinkIcon className="w-4 h-4 text-[#B09C4B] shrink-0" />
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            className="flex-1 px-3 py-1 text-xs font-sans bg-white border border-[#D9DEE2] rounded-md focus:outline-hidden focus:border-[#B09C4B]"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleApplyLink();
              } else if (e.key === "Escape") {
                setShowLinkInput(false);
              }
            }}
            autoFocus
          />
          <button
            type="button"
            onClick={handleApplyLink}
            className="p-1.5 bg-[#0D2C49] text-white rounded-md hover:bg-[#081D2E] transition-colors"
            title="Apply link"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowLinkInput(false)}
            className="p-1.5 text-[#64717C] hover:bg-white rounded-md transition-colors"
            title="Cancel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="p-4 sm:p-5 min-h-[360px] font-sans text-sm text-[#081D2E]">
        <EditorContent
          editor={editor}
          className="prose max-w-none focus:outline-hidden
            [&_.ProseMirror]:outline-hidden
            [&_.ProseMirror]:min-h-[300px]
            [&_.ProseMirror_p]:mb-3
            [&_.ProseMirror_p]:leading-relaxed
            [&_.ProseMirror_h2]:text-xl
            [&_.ProseMirror_h2]:font-serif
            [&_.ProseMirror_h2]:font-semibold
            [&_.ProseMirror_h2]:text-[#081D2E]
            [&_.ProseMirror_h2]:mt-6
            [&_.ProseMirror_h2]:mb-2
            [&_.ProseMirror_h3]:text-lg
            [&_.ProseMirror_h3]:font-serif
            [&_.ProseMirror_h3]:font-medium
            [&_.ProseMirror_h3]:text-[#081D2E]
            [&_.ProseMirror_h3]:mt-5
            [&_.ProseMirror_h3]:mb-2
            [&_.ProseMirror_h4]:text-base
            [&_.ProseMirror_h4]:font-sans
            [&_.ProseMirror_h4]:font-semibold
            [&_.ProseMirror_h4]:text-[#081D2E]
            [&_.ProseMirror_h4]:mt-4
            [&_.ProseMirror_h4]:mb-2
            [&_.ProseMirror_ul]:list-disc
            [&_.ProseMirror_ul]:pl-5
            [&_.ProseMirror_ul]:mb-3
            [&_.ProseMirror_ol]:list-decimal
            [&_.ProseMirror_ol]:pl-5
            [&_.ProseMirror_ol]:mb-3
            [&_.ProseMirror_li]:mb-1
            [&_.ProseMirror_blockquote]:border-l-4
            [&_.ProseMirror_blockquote]:border-[#B09C4B]
            [&_.ProseMirror_blockquote]:pl-4
            [&_.ProseMirror_blockquote]:italic
            [&_.ProseMirror_blockquote]:text-[#64717C]
            [&_.ProseMirror_blockquote]:my-4
            [&_.ProseMirror_pre]:bg-[#081D2E]
            [&_.ProseMirror_pre]:text-white
            [&_.ProseMirror_pre]:p-3.5
            [&_.ProseMirror_pre]:rounded-lg
            [&_.ProseMirror_pre]:overflow-x-auto
            [&_.ProseMirror_pre]:my-4
            [&_.ProseMirror_pre]:text-xs
            [&_.ProseMirror_pre]:font-mono
            [&_.ProseMirror_code]:bg-gray-100
            [&_.ProseMirror_code]:px-1.5
            [&_.ProseMirror_code]:py-0.5
            [&_.ProseMirror_code]:rounded
            [&_.ProseMirror_code]:text-xs
            [&_.ProseMirror_code]:font-mono
            [&_.ProseMirror_a]:text-[#0D2C49]
            [&_.ProseMirror_a]:underline
            [&_.ProseMirror_a]:decoration-[#B09C4B]
            [&_.ProseMirror_a]:decoration-1
            [&_.ProseMirror_a]:underline-offset-2
            [&_.ProseMirror_hr]:border-[#D9DEE2]
            [&_.ProseMirror_hr]:my-6"
        />
      </div>
    </div>
  );
}
