"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button, Modal, useUi } from "./_components/ui";

/** The short link for a form (csieeeiit.cloud/f/<link-name>), plus a QR code and a ready-to-post message. */
export const shortLink = (slug: string) =>
  `${window.location.origin}/f/${encodeURIComponent(slug)}`;

export function LinkDialog({
  open,
  onClose,
  slug,
  title,
  isOpen,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  title: string;
  isOpen: boolean;
}) {
  const { toast } = useUi();
  const [qr, setQr] = useState("");
  const link = shortLink(slug);
  // Tagged copies, so the form's stats can tell where people came from.
  const tagged = (source: string) => `${link}?s=${source}`;
  const message = `📝 ${title}\n\nApply here 👉 ${tagged("wa")}\n\nIEEE Computer Society Student Branch Chapter of IIT`;

  useEffect(() => {
    if (!open) return;
    // Large and with a margin, so it scans from a printed poster.
    QRCode.toDataURL(`${link}?s=qr`, {
      width: 1024,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#1e1e1e", light: "#ffffff" },
    }).then(setQr, () => setQr(""));
  }, [open, link]);

  const copy = (text: string, done: string) =>
    navigator.clipboard?.writeText(text).then(
      () => toast(done),
      () =>
        toast("Couldn't copy. Select the text and copy it instead.", "error"),
    );

  return (
    <Modal open={open} onClose={onClose} title="Share link" wide>
      {!isOpen && (
        <p className="m-0 mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          This form is closed. The link works, but people will see the closed
          message until you open it.
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-[1fr_200px]">
        <div className="grid content-start gap-4">
          <div>
            <p className="m-0 mb-1.5 text-[13px] font-medium text-ink/70">
              Short link
            </p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-black/[0.05] px-3 py-2.5 font-mono text-[14px]">
                {link.replace(/^https?:\/\//, "")}
              </code>
              <Button
                variant="primary"
                onClick={() => copy(link, "Link copied")}
              >
                Copy
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-ink/50">Copy for:</span>
              {[
                ["Instagram", "ig"],
                ["LinkedIn", "li"],
                ["Facebook", "fb"],
                ["Email", "email"],
              ].map(([label, source]) => (
                <button
                  key={source}
                  type="button"
                  onClick={() => copy(tagged(source), `${label} link copied`)}
                  className="h-7 cursor-pointer rounded-full px-2.5 text-[12px] font-medium ring-1 ring-black/12 hover:bg-black/[0.04]"
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="m-0 mt-1.5 text-[12px] leading-snug text-ink/50">
              Opens the form with the website&apos;s opening animation. When
              posted on WhatsApp, Instagram or LinkedIn it shows the form&apos;s
              title and description. The QR code, WhatsApp message and
              &ldquo;Copy for&rdquo; links are tagged, so Stats shows where
              people came from.
            </p>
          </div>
          <div>
            <p className="m-0 mb-1.5 text-[13px] font-medium text-ink/70">
              Message for WhatsApp or a post
            </p>
            <pre className="m-0 rounded-lg bg-black/[0.035] px-3 py-2.5 font-sans text-[13px] leading-relaxed whitespace-pre-wrap">
              {message}
            </pre>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={() => copy(message, "Message copied")}>
                Copy message
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center rounded-lg bg-[#25d366] px-3 text-[13px] font-medium text-white hover:bg-[#1fb757]"
              >
                Share on WhatsApp
              </a>
            </div>
          </div>
        </div>
        <div className="text-center">
          <div className="overflow-hidden rounded-xl ring-1 ring-black/[0.08]">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qr}
                alt={`QR code for ${link}`}
                className="block w-full"
              />
            ) : (
              <div className="aspect-square bg-black/[0.04]" />
            )}
          </div>
          {qr && (
            <a
              href={qr}
              download={`${slug}-qr.png`}
              className="mt-2 inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-medium ring-1 ring-black/12 hover:bg-black/[0.03]"
            >
              Download QR for posters
            </a>
          )}
        </div>
      </div>
      <div className="mt-5 flex justify-end">
        <Button onClick={onClose}>Done</Button>
      </div>
    </Modal>
  );
}
