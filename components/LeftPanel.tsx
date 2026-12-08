"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/client/store";
import { ProspectForm } from "./ProspectForm";
import { PowerHour } from "./PowerHour";
import { QueueList } from "./QueueList";
import { Kbd, ModKey, cx } from "./ui";

type Tab = "single" | "batch";

export function LeftPanel() {
  const [tab, setTab] = useState<Tab>("single");
  const queueState = useStore((s) => s.queue.state);

  useEffect(() => {
    const onFocus = () => setTab("single");
    window.addEventListener("fw:focus-name", onFocus);
    return () => window.removeEventListener("fw:focus-name", onFocus);
  }, []);

  return (
    <aside
      aria-label="Prospects"
      className="flex min-w-0 flex-col border-b border-hairline min-[900px]:sticky min-[900px]:top-14 min-[900px]:h-[calc(100vh-3.5rem)] min-[900px]:border-b-0 min-[900px]:border-r"
    >
      <div role="tablist" aria-label="Lookup type" className="flex shrink-0 border-b border-hairline px-4 min-[900px]:px-5">
        {(
          [
            ["single", "Single prospect"],
            ["batch", "Power Hour"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
            className={cx(
              "-mb-px mr-5 flex h-11 items-center gap-2 border-b-2 text-[13px] font-medium transition-colors",
              tab === id ? "border-accent text-ink" : "border-transparent text-slate hover:text-ink",
            )}
          >
            {label}
            {id === "single" && (
              <span aria-hidden className="hidden items-center gap-0.5 xl:flex">
                <Kbd>
                  <ModKey />
                </Kbd>
                <Kbd>K</Kbd>
              </span>
            )}
            {id === "batch" && queueState !== "idle" && (
              <span className={cx("h-1.5 w-1.5 rounded-full", queueState === "running" ? "bg-accent fw-pulse" : "bg-warn")} aria-label={queueState} />
            )}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div id="panel-single" role="tabpanel" aria-labelledby="tab-single" hidden={tab !== "single"}>
          <ProspectForm />
        </div>
        <div id="panel-batch" role="tabpanel" aria-labelledby="tab-batch" hidden={tab !== "batch"}>
          <PowerHour />
        </div>
        <QueueList />
      </div>
    </aside>
  );
}
