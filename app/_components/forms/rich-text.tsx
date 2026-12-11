import { Fragment, type ReactNode } from "react";

/**
 * Renders admin-written text with light formatting. Never interprets HTML: everything becomes
 * React elements, so a form's text can't inject markup or scripts.
 *
 * Blocks (a blank line starts a new paragraph):
 *   # Heading            ## Smaller heading
 *   - bullet / * bullet  1. numbered item
 * Inline:
 *   **bold**  *italic*  __underline__  ~~strikethrough~~  [link text](https://…)  bare URLs
 *
 * The editor's formatting toolbar writes this syntax (see app/admin/rich-text-input.tsx).
 */

const INLINE =
  /(https?:\/\/[^\s)<>]+)|\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])/;

const linkClass = "break-words text-ember underline underline-offset-4 hover:opacity-80";

function inline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let n = 0;
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) {
      out.push(<Fragment key={`${key}-${n++}`}>{rest}</Fragment>);
      break;
    }
    if (match.index > 0) out.push(<Fragment key={`${key}-${n++}`}>{rest.slice(0, match.index)}</Fragment>);
    const k = `${key}-${n++}`;
    const [, url, linkText, linkUrl, bold, underline, strike, italic] = match;
    if (url) {
      // Leave trailing punctuation out of the link: "see https://x.com." links to x.com.
      const clean = url.replace(/[.,;:!?]+$/, "");
      out.push(
        <a key={k} href={clean} target="_blank" rel="noopener noreferrer" className={`break-all ${linkClass}`}>
          {clean}
        </a>,
      );
      if (clean.length < url.length) out.push(<Fragment key={`${k}-p`}>{url.slice(clean.length)}</Fragment>);
    } else if (linkText) {
      out.push(
        <a key={k} href={linkUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
          {inline(linkText, k)}
        </a>,
      );
    } else if (bold) out.push(<strong key={k} className="font-semibold text-ink">{inline(bold, k)}</strong>);
    else if (underline) out.push(<u key={k} className="underline-offset-4">{inline(underline, k)}</u>);
    else if (strike) out.push(<s key={k}>{inline(strike, k)}</s>);
    else if (italic) out.push(<em key={k}>{inline(italic, k)}</em>);
    rest = rest.slice(match.index + match[0].length);
  }
  return out;
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h1" | "h2"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;

function blocks(text: string): Block[] {
  const result: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) result.push({ kind: "p", lines: paragraph });
    paragraph = [];
  };
  for (const line of text.replace(/\r\n/g, "\n").trim().split("\n")) {
    const last = result[result.length - 1];
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = /^(#{1,2})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      result.push({ kind: heading[1].length === 1 ? "h1" : "h2", text: heading[2] });
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      flush();
      const kind = BULLET.test(line) ? "ul" : "ol";
      const item = line.replace(kind === "ul" ? BULLET : NUMBER, "");
      if (last && last.kind === kind && paragraph.length === 0) last.items.push(item);
      else result.push({ kind, items: [item] });
    } else paragraph.push(line);
  }
  flush();
  return result;
}

export function RichText({
  text,
  className = "",
  scrollable,
  id,
}: {
  text: string;
  className?: string;
  scrollable?: boolean;
  id?: string;
}) {
  return (
    <div id={id} className={`flex flex-col gap-4 ${className}`} {...(scrollable ? { tabIndex: 0, role: "region", "aria-label": "About this form" } : {})}>
      {blocks(text).map((block, index) => {
        const key = `b${index}`;
        switch (block.kind) {
          case "h1":
            return (
              <p key={key} role="heading" aria-level={3} className="m-0 mt-1 text-[1.25em] leading-snug font-semibold tracking-tight text-ink">
                {inline(block.text, key)}
              </p>
            );
          case "h2":
            return (
              <p key={key} role="heading" aria-level={4} className="m-0 mt-1 text-[1.08em] leading-snug font-semibold text-ink">
                {inline(block.text, key)}
              </p>
            );
          case "ul":
          case "ol": {
            const List = block.kind;
            return (
              <List key={key} className={`m-0 flex flex-col gap-1.5 pl-6 marker:text-brand ${block.kind === "ul" ? "list-disc" : "list-decimal"}`}>
                {block.items.map((item, i) => (
                  <li key={i}>{inline(item, `${key}-${i}`)}</li>
                ))}
              </List>
            );
          }
          default:
            return (
              <p key={key} className="m-0 leading-relaxed">
                {block.lines.map((line, i) => (
                  <Fragment key={i}>
                    {i > 0 && <br />}
                    {inline(line, `${key}-${i}`)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
