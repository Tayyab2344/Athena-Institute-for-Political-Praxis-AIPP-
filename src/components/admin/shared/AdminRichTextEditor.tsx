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
  Minus,
  Undo,
  Redo,
  Link as LinkIcon,
  Check,
  X
} from "lucide-react";

interface AdminRichTextEditorProps {
  value?: unknown;
  onChange: (html: string, json: Record<string, unknown>) => void;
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

function safeInitialContent(val: unknown): Record<string, unknown> | string {
  if (typeof val === "string") {
    return val;
  }
  if (val && typeof val === "object" && !Array.isArray(val)) {
    const obj = val as Record<string, unknown>;
    if (obj.type === "doc" && Array.isArray(obj.content)) {
      return obj;
    }
  }
  return DEFAULT_DOC;
}

export default function AdminRichTextEditor({
  value,
  onChange,
  editable = true
}: AdminRichTextEditorProps) {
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
    content: safeInitialContent(value),
    editable,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML(), ed.getJSON() as Record<string, unknown>);
    }
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (value) {
      if (typeof value === "string") {
        if (editor.getHTML() !== value) {
          editor.commands.setContent(value);
        }
      } else if (typeof value === "object") {
        const currentJson = JSON.stringify(editor.getJSON());
        const incomingJson = JSON.stringify(value);
        if (currentJson !== incomingJson) {
          editor.commands.setContent(safeInitialContent(value));
        }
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
      <div className="border border-[#D9DEE2] rounded-xl bg-white p-6 min-h-[280px] flex items-center justify-center text-sm font-sans text-[#64717C]">
        Loading rich text editor...
      </div>
    );
  }

  return (
    <div className="border border-[#D9DEE2] rounded-xl bg-white overflow-hidden shadow-xs focus-within:border-[#B09C4B] transition-colors">
      <div className="flex flex-wrap items-center gap-1 p-2 bg-[#F7F7F7] border-b border-[#D9DEE2]">
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`p-1.5 rounded-md text-xs font-serif font-semibold transition-colors ${editor.isActive("heading", { level: 2 })
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Heading 2"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className={`p-1.5 rounded-md text-xs font-serif font-semibold transition-colors ${editor.isActive("heading", { level: 3 })
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Heading 3"
        >
          <Heading3 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleHeading({ level: 4 }).run()}
          className={`p-1.5 rounded-md text-xs font-serif font-semibold transition-colors ${editor.isActive("heading", { level: 4 })
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Heading 4"
        >
          <Heading4 className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("bold")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Bold"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("italic")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Italic"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("underline")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Underline"
        >
          <UnderlineIcon className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("strike")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Strikethrough"
        >
          <Strikethrough className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("bulletList")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Bullet List"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("orderedList")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Numbered List"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("blockquote")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Blockquote"
        >
          <Quote className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          className="p-1.5 rounded-md text-[#081D2E] hover:bg-[#E5E9EC] transition-colors"
          title="Horizontal Rule"
        >
          <Minus className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={handleOpenLinkModal}
          className={`p-1.5 rounded-md transition-colors ${editor.isActive("link")
            ? "bg-[#081D2E] text-white"
            : "text-[#081D2E] hover:bg-[#E5E9EC]"
            }`}
          title="Insert / Remove Link"
        >
          <LinkIcon className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-[#D9DEE2] mx-1" />

        <button
          type="button"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          className="p-1.5 rounded-md text-[#081D2E] hover:bg-[#E5E9EC] transition-colors disabled:opacity-40"
          title="Undo"
        >
          <Undo className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          className="p-1.5 rounded-md text-[#081D2E] hover:bg-[#E5E9EC] transition-colors disabled:opacity-40"
          title="Redo"
        >
          <Redo className="w-4 h-4" />
        </button>
      </div>

      {showLinkInput && (
        <div className="flex items-center gap-2 p-2.5 bg-[#FAF8F5] border-b border-[#D9DEE2] animate-in fade-in">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.org/resource"
            className="flex-1 px-3 py-1.5 text-xs font-sans rounded-md border border-[#D9DEE2] bg-white focus:outline-hidden focus:border-[#B09C4B]"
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
            className="px-3 py-1.5 bg-[#081D2E] text-white text-xs font-sans font-medium rounded-md hover:bg-[#0D2C49] transition-colors flex items-center gap-1"
          >
            <Check className="w-3.5 h-3.5" />
            Apply
          </button>
          <button
            type="button"
            onClick={() => setShowLinkInput(false)}
            className="p-1.5 text-[#64717C] hover:text-[#081D2E] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="p-4 sm:p-6 min-h-[280px] max-h-[600px] overflow-y-auto">
        <EditorContent
          editor={editor}
          className="prose max-w-none text-[#081D2E] font-sans text-sm focus:outline-hidden leading-relaxed"
        />
      </div>
    </div>
  );
}

