"use client";

import { Component, type ReactNode } from "react";

/** Stops one bad dossier from blanking the whole workspace. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string | null }, { failed: boolean; lastKey: string | null }> {
  state = { failed: false, lastKey: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: { resetKey: string | null }, state: { failed: boolean; lastKey: string | null }) {
    return props.resetKey !== state.lastKey ? { failed: false, lastKey: props.resetKey } : null;
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="rounded-md border border-danger-line bg-sheet p-8">
        <h2 className="font-display text-[20px] font-semibold text-ink">This dossier couldn&apos;t be shown.</h2>
        <p className="mt-2 max-w-[60ch] text-[13.5px] leading-relaxed text-slate">Something in it didn&apos;t display properly. Your other prospects are fine: pick another from the list, or research this one again.</p>
      </div>
    );
  }
}
