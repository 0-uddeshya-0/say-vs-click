import type { ReactNode } from "react"
import { Progress } from "@/components/ui/progress"
import { COPY } from "@/copy"

const preview = typeof location !== "undefined" && new URLSearchParams(location.search).has("preview")

/** Page frame: header (study label, progress), then the screen. */
export function Shell({ children, progressLabel, progressValue, fill = false }: { children: ReactNode; progressLabel?: string; progressValue?: number; fill?: boolean }) {
  return (
    <div className={fill ? "flex h-svh flex-col" : "flex min-h-svh flex-col"}>
      <header className="sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-4 border-b border-border bg-background px-6">
        <span className="flex min-w-0 items-center gap-3">
          <span className="truncate text-sm font-semibold">{COPY.headerLabel}</span>
          {preview ? <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[13px] text-muted-foreground">{COPY.deb.previewBadge}</span> : null}
        </span>
        {progressLabel ? (
          <span className="flex shrink-0 items-center gap-3">
            <span className="num text-[13px] text-muted-foreground" aria-live="polite">{progressLabel}</span>
            {progressValue !== undefined ? <Progress value={Math.round(progressValue * 100)} aria-label={progressLabel} className="h-1 w-24" /> : null}
          </span>
        ) : null}
      </header>
      <main className={fill ? "min-h-0 flex-1" : "flex-1"}>{children}</main>
    </div>
  )
}

/** Reading column for text-first screens (consent, instructions, questions, debrief). */
export function Page({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[688px] px-6 pb-16 pt-12 ${className}`}>{children}</div>
}

export function Footer() {
  return <p className="mx-auto mb-10 mt-2 max-w-[640px] px-6 text-center text-[13px] text-muted-foreground">{COPY.footer}</p>
}
