"use client";

import { forwardRef, useCallback, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/* --------------------------------- Button -------------------------------- */

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }>(
  function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cx(
          "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium tracking-[-0.005em] transition-[background-color,color,border-color,opacity,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-40",
          size === "sm" ? "h-7 px-2.5 text-[12.5px]" : "h-9 px-4 text-[13.5px]",
          variant === "primary" && "bg-accent font-semibold text-accent-ink shadow-[0_1px_0_rgba(255,255,255,0.12)_inset] hover:opacity-90 active:opacity-80",
          variant === "secondary" && "border border-hairline-strong bg-raised text-ink hover:border-[color:var(--slate)]/40 hover:bg-sunk",
          variant === "ghost" && "text-slate hover:bg-sunk hover:text-ink",
          variant === "danger" && "border border-danger-line bg-danger-soft text-danger hover:opacity-90",
          className,
        )}
        {...rest}
      />
    );
  },
);

/* ---------------------------------- Kbd ---------------------------------- */

export function Kbd({ children, className, decorative }: { children: ReactNode; className?: string; decorative?: boolean }) {
  return (
    <kbd
      aria-hidden={decorative || undefined}
      className={cx(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] border border-hairline-strong bg-sunk px-1 font-mono text-[10.5px] leading-none text-slate",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function useIsMac() {
  const [mac, setMac] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after mount
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
  }, []);
  return mac;
}

export function ModKey() {
  return <>{useIsMac() ? "⌘" : "Ctrl"}</>;
}

/* ------------------------------ Copy button ------------------------------ */

export function CopyButton({ text, label = "Copy", what, className, size = "sm" }: { text: string; label?: string; what?: string; className?: string; size?: Size }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  }, [text]);
  return (
    <Button size={size} variant="ghost" onClick={onCopy} className={cx("!text-[12px]", copied && "!text-accent-text", className)} aria-label={copied ? "Copied" : what ? `${label} ${what}` : label}>
      <span aria-live="polite">{copied ? "Copied ✓" : label}</span>
    </Button>
  );
}

/* --------------------------------- Badge --------------------------------- */

export function Badge({ tone = "neutral", children, className, mono = false }: { tone?: "neutral" | "accent" | "warn" | "danger"; children: ReactNode; className?: string; mono?: boolean }) {
  return (
    <span
      className={cx(
        "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-xs border px-2 text-[11px] font-medium",
        mono && "font-mono",
        tone === "neutral" && "border-hairline bg-sunk text-slate",
        tone === "accent" && "border-transparent bg-accent-soft text-accent-text",
        tone === "warn" && "border-warn-line bg-warn-soft text-warn",
        tone === "danger" && "border-danger-line bg-danger-soft text-danger",
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------ Form fields ------------------------------ */

export function Field({
  label,
  hint,
  children,
  htmlFor,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  htmlFor: string;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-3 text-[12px] font-medium text-ink">
        <span className="min-w-0">{label}</span>
        {hint && <span className="shrink-0 whitespace-nowrap text-[11px] font-normal text-slate">{hint}</span>}
      </label>
      {children}
    </div>
  );
}

export const inputClass =
  "h-9 w-full rounded-sm border border-hairline bg-raised px-3 text-[13.5px] text-ink transition-[border-color,box-shadow] duration-150 placeholder:text-slate/70 hover:border-hairline-strong focus:border-[color:var(--slate)] focus:shadow-[0_0_0_3px_var(--ring)] focus:outline-none focus-visible:outline-none";

export const textareaClass =
  "w-full rounded-sm border border-hairline bg-raised px-3 py-2 text-[13.5px] leading-relaxed text-ink transition-[border-color,box-shadow] duration-150 placeholder:text-slate/70 hover:border-hairline-strong focus:border-[color:var(--slate)] focus:shadow-[0_0_0_3px_var(--ring)] focus:outline-none focus-visible:outline-none";

/* --------------------------- Dialog and drawer --------------------------- */

function useFocusTrap(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () =>
      Array.from(node?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])') ?? []);
    const first = node?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0];
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
      if (e.key === "Tab") {
        // Keep Tab inside the innermost dialog (e.g. a confirm inside the History drawer).
        e.stopPropagation();
        const els = focusables();
        if (!els.length) return;
        const firstEl = els[0]!;
        const lastEl = els[els.length - 1]!;
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    node?.addEventListener("keydown", onKey);
    return () => {
      node?.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open]);
  return ref;
}

export function Dialog({ open, onClose, title, children, footer, width = 520, description }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; width?: number; description?: string }) {
  const ref = useFocusTrap(open, onClose);
  const id = useId();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-scrim px-4 py-[8vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} className="fw-in w-full rounded-md border border-hairline bg-sheet shadow-[var(--shadow)]" style={{ maxWidth: width }}>
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div>
            <h2 id={`${id}-t`} className="font-display text-[18px] font-semibold leading-tight text-ink">
              {title}
            </h2>
            {description && <p className="mt-1 text-[13px] text-slate">{description}</p>}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            Esc
          </Button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-hairline px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, children, width = 640, kicker }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number; kicker?: string }) {
  const ref = useFocusTrap(open, onClose);
  const id = useId();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} className="fw-in flex h-full w-full flex-col border-l border-hairline bg-paper shadow-[var(--shadow)]" style={{ maxWidth: width }}>
        <div className="flex items-center justify-between gap-4 border-b border-hairline bg-sheet px-6 py-4">
          <div>
            {kicker && <div className="label-caps mb-1">{kicker}</div>}
            <h2 id={`${id}-t`} className="font-display text-[20px] font-semibold leading-none text-ink">
              {title}
            </h2>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            Close <Kbd>Esc</Kbd>
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------ Section label ---------------------------- */

/** Card heading. `index` is accepted for compatibility but no longer shown. */
export function SectionHead({ title, aside, id }: { index?: string; title: string; aside?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
      <h3 id={id} className="font-display text-[14.5px] font-semibold text-ink">
        {title}
      </h3>
      {aside}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cx("inline-block h-1.5 w-1.5 rounded-full bg-accent fw-pulse", className)} />;
}
