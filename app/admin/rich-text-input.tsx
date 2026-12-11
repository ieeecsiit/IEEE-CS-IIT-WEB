"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { RichText } from "@/app/_components/forms/rich-text";
import { stripFormatting } from "@/shared/forms";
import { adminInput } from "./_components/ui";

/**
 * A text box whose formatting toolbar (bold, italic, underline, strikethrough, link, headings,
 * lists) pops up above the text when some is selected, like Google Docs. It writes the light syntax that RichText
 * renders, so what's saved stays plain text and can never carry HTML.
 */
export function RichTextInput({
  id,
  value,
  onChange,
  rows = 3,
  placeholder,
  ariaLabel,
  headings = true,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  ariaLabel?: string;
  /** Offer heading and list buttons (off for short one-line texts). */
  headings?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState(false);
  /** Where the pop-up toolbar sits, relative to the box; null while nothing is selected. */
  const [popup, setPopup] = useState<{ top: number; left: number; below: boolean; boxWidth: number } | null>(null);
  const [barWidth, setBarWidth] = useState(0);

  /** Shows the toolbar just above the selection (below it when there's no room), or hides it. */
  const placePopup = () => {
    const el = ref.current;
    if (!el || document.activeElement !== el || el.selectionStart === el.selectionEnd) return setPopup(null);
    const start = caretPosition(el, el.selectionStart);
    const end = caretPosition(el, el.selectionEnd);
    const sameLine = Math.abs(start.top - end.top) < 2;
    const left = sameLine ? (start.left + end.left) / 2 : start.left;
    const top = start.top;
    // The toolbar is about 36px tall; flip below the selection if it would leave the page.
    const below = el.getBoundingClientRect().top + top - 44 < 64;
    setPopup({ top: below ? end.top + end.height + 6 : top - 6, left, below, boxWidth: box.current?.offsetWidth ?? el.offsetWidth });
  };

  // Measure the toolbar once it shows, so it can be kept inside the box.
  useLayoutEffect(() => {
    if (popup && bar.current) setBarWidth(bar.current.offsetWidth);
  }, [popup]);

  /** Replaces the selection [start, end) with `text`, then selects [selStart, selEnd) inside it. */
  const apply = (start: number, end: number, text: string, selStart: number, selEnd: number) => {
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + selStart, start + selEnd);
      placePopup();
    });
  };

  const selection = () => {
    const el = ref.current!;
    return { start: el.selectionStart, end: el.selectionEnd, text: value.slice(el.selectionStart, el.selectionEnd) };
  };

  /** Wraps the selection in a marker, or unwraps it when it's already wrapped. */
  const wrap = (marker: string, placeholderText: string) => {
    const { start, end, text } = selection();
    const before = value.slice(start - marker.length, start);
    const after = value.slice(end, end + marker.length);
    if (text && before === marker && after === marker) {
      return apply(start - marker.length, end + marker.length, text, 0, text.length);
    }
    if (text.startsWith(marker) && text.endsWith(marker) && text.length > marker.length * 2) {
      const inner = text.slice(marker.length, -marker.length);
      return apply(start, end, inner, 0, inner.length);
    }
    // Keep spaces outside the markers: "**bold **" doesn't render as bold.
    const lead = text.match(/^\s*/)![0];
    const trail = text.slice(lead.length).match(/\s*$/)![0];
    const core = text.slice(lead.length, text.length - trail.length) || placeholderText;
    const out = `${lead}${marker}${core}${marker}${trail}`;
    apply(start, end, out, lead.length + marker.length, lead.length + marker.length + core.length);
  };

  const link = () => {
    const { start, end, text } = selection();
    const url = window.prompt("Link address (https://…)", "https://");
    if (!url || !/^(https?:\/\/|mailto:)\S+$/.test(url.trim())) return;
    const label = text.trim() || "link text";
    const out = `[${label}](${url.trim()})`;
    apply(start, end, out, 1, 1 + label.length);
  };

  /** Adds (or removes) a prefix at the start of every selected line. */
  const prefixLines = (make: (index: number) => string, pattern: RegExp) => {
    const { start, end } = selection();
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const nextBreak = value.indexOf("\n", end);
    const lineEnd = nextBreak === -1 ? value.length : nextBreak;
    const lines = value.slice(lineStart, lineEnd).split("\n");
    const all = lines.every((line) => pattern.test(line));
    const out = lines.map((line, i) => (all ? line.replace(pattern, "") : make(i) + line.replace(/^(#{1,2}|[-*•]|\d+[.)])\s+/, ""))).join("\n");
    apply(lineStart, lineEnd, out, 0, out.length);
  };

  const clear = () => {
    const { start, end, text } = selection();
    if (!text) return;
    const out = stripFormatting(text).replace(/^\s*([-*•]|\d+[.)])\s+/gm, "");
    apply(start, end, out, 0, out.length);
  };

  type Action = "bold" | "italic" | "underline" | "strike" | "link" | "h1" | "h2" | "bullets" | "numbers" | "clear";
  const run = (action: Action) => {
    switch (action) {
      case "bold":
        return wrap("**", "bold text");
      case "italic":
        return wrap("*", "italic text");
      case "underline":
        return wrap("__", "underlined text");
      case "strike":
        return wrap("~~", "struck text");
      case "link":
        return link();
      case "h1":
        return prefixLines(() => "# ", /^#\s+/);
      case "h2":
        return prefixLines(() => "## ", /^##\s+/);
      case "bullets":
        return prefixLines(() => "- ", /^\s*[-*•]\s+/);
      case "numbers":
        return prefixLines((i) => `${i + 1}. `, /^\s*\d+[.)]\s+/);
      case "clear":
        return clear();
    }
  };

  const tools: { action: Action; label: string; title: string; className?: string }[] = [
    { action: "bold", label: "B", title: "Bold (Ctrl+B)", className: "font-bold" },
    { action: "italic", label: "I", title: "Italic (Ctrl+I)", className: "italic font-serif" },
    { action: "underline", label: "U", title: "Underline (Ctrl+U)", className: "underline" },
    { action: "strike", label: "S", title: "Strikethrough", className: "line-through" },
    { action: "link", label: "🔗", title: "Insert link (Ctrl+K)" },
    ...(headings
      ? ([
          { action: "h1", label: "H1", title: "Heading", className: "font-semibold" },
          { action: "h2", label: "H2", title: "Smaller heading", className: "font-semibold text-[11px]" },
          { action: "bullets", label: "•", title: "Bulleted list", className: "text-base" },
          { action: "numbers", label: "1.", title: "Numbered list" },
        ] as const)
      : []),
    { action: "clear", label: "Tx", title: "Remove formatting from the selection", className: "text-ink/60" },
  ];

  const popupLeft = popup ? Math.max(0, Math.min(popup.left - barWidth / 2, popup.boxWidth - barWidth)) : 0;

  return (
    <div ref={box} className="group relative rounded-lg border border-black/15 bg-white focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/25">
      {popup && !preview && (
        <div
          ref={bar}
          role="toolbar"
          aria-label="Formatting"
          style={{ top: popup.top, left: popupLeft }}
          className={`absolute z-50 flex items-center gap-0.5 rounded-lg bg-ink p-1 whitespace-nowrap text-white shadow-[0_8px_24px_-6px_rgba(0,0,0,0.45)] motion-safe:animate-[form-section-in_.12s_ease-out] ${
            popup.below ? "" : "-translate-y-full"
          }`}
        >
          {tools.map((tool) => (
            <button
              key={tool.title}
              type="button"
              title={tool.title}
              aria-label={tool.title}
              onMouseDown={(e) => e.preventDefault()} // keep the text selected
              onClick={() => run(tool.action)}
              className={`grid h-7 min-w-7 cursor-pointer place-items-center rounded px-1.5 text-[13px] leading-none text-white/90 hover:bg-white/15 ${tool.className ?? ""}`}
            >
              {tool.label}
            </button>
          ))}
        </div>
      )}
      {preview ? (
        <div className="min-h-[4.5rem] px-3 py-2 text-sm leading-relaxed text-ink/80">
          {value.trim() ? <RichText text={value} className="gap-3" /> : <span className="text-ink/35">Nothing to preview.</span>}
        </div>
      ) : (
        <textarea
          ref={ref}
          id={id}
          aria-label={ariaLabel}
          rows={rows}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onSelect={placePopup}
          onBlur={() => setPopup(null)}
          onScroll={placePopup}
          onKeyDown={(e) => {
            if (e.key === "Escape" && popup) {
              e.preventDefault();
              return setPopup(null);
            }
            if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
            const key = e.key.toLowerCase();
            const action = ({ b: "bold", i: "italic", u: "underline", k: "link" } as const)[key as "b"];
            if (action) {
              e.preventDefault();
              run(action);
            }
          }}
          className={`${adminInput} resize-y rounded-lg border-0 pb-6 focus:ring-0`}
        />
      )}
      <div className="pointer-events-none absolute right-2 bottom-1 flex items-center gap-2 text-[11px] text-ink/40 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {!preview && <span className="max-sm:hidden">Select text to format it</span>}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setPreview(!preview)}
          aria-pressed={preview}
          className="pointer-events-auto cursor-pointer rounded px-1.5 py-0.5 font-medium text-ink/55 hover:bg-black/[0.07]"
        >
          {preview ? "Edit" : "Preview"}
        </button>
      </div>
    </div>
  );
}

const MIRRORED = [
  "boxSizing", "width", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "fontStyle", "fontVariant", "fontWeight",
  "fontStretch", "fontSize", "lineHeight", "fontFamily", "textAlign", "textTransform", "textIndent",
  "letterSpacing", "wordSpacing", "tabSize",
] as const;

/** Pixel position of a character in a textarea (relative to the textarea), via a hidden copy of it. */
function caretPosition(el: HTMLTextAreaElement, index: number) {
  const style = getComputedStyle(el);
  const mirror = document.createElement("div");
  for (const prop of MIRRORED) mirror.style[prop] = style[prop];
  Object.assign(mirror.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px", whiteSpace: "pre-wrap", overflowWrap: "break-word", overflow: "hidden" });
  mirror.textContent = el.value.slice(0, index);
  const marker = document.createElement("span");
  marker.textContent = el.value.slice(index) || ".";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const position = {
    top: marker.offsetTop - el.scrollTop,
    left: marker.offsetLeft - el.scrollLeft,
    height: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.25,
  };
  mirror.remove();
  return position;
}
