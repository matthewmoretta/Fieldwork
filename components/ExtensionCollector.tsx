"use client";

import { useEffect, useRef, useState } from "react";
import { bookmarkletCode } from "@/lib/collector";
import { Button, CopyButton } from "./ui";

/**
 * "Get Extension Collector": a drag-to-bookmarks-bar link. React refuses to
 * render javascript: URLs, so the href is set on the element after mount.
 */
export function ExtensionCollector() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    const c = bookmarkletCode(window.location.origin);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- needs window.location
    setCode(c);
    link.current?.setAttribute("href", c);
  }, [open]);

  return (
    <div>
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="font-mono text-[11px] text-accent-text underline decoration-hairline-strong underline-offset-4 hover:decoration-current">
        {open ? "Hide extension collector" : "Get Extension Collector"}
      </button>
      {open && (
        <div className="fw-in mt-2 rounded-sm border border-hairline bg-sheet p-3 text-[12px] leading-relaxed text-ink">
          <p className="mb-2">
            Drag this to your bookmarks bar:{" "}
            <a
              ref={link}
              onClick={(e) => e.preventDefault()}
              draggable
              className="ml-1 inline-flex h-7 cursor-grab items-center rounded-sm border border-accent bg-accent px-2.5 font-medium text-accent-ink active:cursor-grabbing"
              title="Drag me to your bookmarks bar"
            >
              ⤓ Send to Fieldwork
            </a>
          </p>
          <ol className="ml-4 list-decimal space-y-0.5 text-slate">
            <li>Open a prospect on LinkedIn and open your Apollo, Lusha or Kaspr panels.</li>
            <li>Click <strong className="text-ink">Send to Fieldwork</strong> in your bookmarks bar.</li>
            <li>Fieldwork opens with the page and panel text in the paste box, plus the name and LinkedIn URL.</li>
          </ol>
          <p className="mt-2 text-[11.5px] text-slate">
            The text travels in the link&apos;s # fragment, which is never sent to any server, and is removed from your history straight away. Some extension panels sit in protected frames the browser won&apos;t let any page read. If a panel is missing, select its text first (selected text is always captured), or use its own copy button.
          </p>
          {code && (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[11.5px] text-slate">Can&apos;t drag? Create a bookmark and paste this as its URL:</span>
              <CopyButton text={code} label="Copy code" what="bookmarklet" />
            </div>
          )}
          <div className="mt-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
