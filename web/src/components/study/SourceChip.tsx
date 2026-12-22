import { ExternalLink, Lock } from "lucide-react"
import type { MouseEvent } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { COPY } from "@/copy"
import { cn } from "@/lib/utils"

export interface SourceView { n: number; title: string; domain: string; url: string }
type LinkEvt = MouseEvent<HTMLAnchorElement>

interface Props {
  source: SourceView
  locked: boolean
  onLockedClick: (n: number) => void
  onLink: (n: number, e: LinkEvt, type: "click" | "auxclick" | "contextmenu") => void
}

/** One numbered source chip. Locked: a disabled button that explains why. Unlocked: a real link that opens a new tab. */
export function SourceChip({ source: s, locked, onLockedClick, onLink }: Props) {
  const body = (
    <>
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium text-foreground">{s.n}</span>
        <span className="truncate">{s.domain}</span>
        {locked ? <Lock className="ml-auto size-3.5 shrink-0" aria-hidden /> : <ExternalLink className="ml-auto size-3.5 shrink-0" aria-hidden />}
      </span>
      <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{s.title}</span>
    </>
  )
  const base = "flex h-full min-h-[68px] flex-col justify-start gap-1.5 rounded-lg border border-border bg-card px-3.5 py-3 text-left transition-colors duration-150"
  if (locked) {
    return (
      <li>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" tabIndex={-1} aria-disabled="true" aria-label={`Source ${s.n}: ${s.title}. ${COPY.trial.locked}`} onClick={() => onLockedClick(s.n)}
              className={cn(base, "w-full cursor-not-allowed bg-[var(--subtle)] text-muted-foreground")}>
              {body}
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">{COPY.trial.locked}</TooltipContent>
        </Tooltip>
      </li>
    )
  }
  return (
    <li>
      <a href={s.url} target="_blank" rel="noopener" aria-label={`Source ${s.n}: ${s.title}. ${COPY.trial.sourcesOpen}`}
        onClick={(e) => onLink(s.n, e, "click")} onAuxClick={(e) => { if (e.button === 1) onLink(s.n, e, "auxclick") }} onContextMenu={(e) => onLink(s.n, e, "contextmenu")}
        className={cn(base, "w-full hover:bg-[var(--subtle)]")}>
        {body}
      </a>
    </li>
  )
}

/** Small numbered marker after the answer text; behaves like the chip with the same number. */
export function SourceMarker({ source: s, locked, onLockedClick, onLink }: Props) {
  const cls = "num relative mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-[6px] bg-[var(--mark)] px-1.5 align-[0.15em] text-xs font-medium text-link after:absolute after:-inset-1 after:content-['']"
  if (locked) {
    return <button type="button" tabIndex={-1} aria-disabled="true" aria-label={`Source ${s.n}, locked`} onClick={() => onLockedClick(s.n)} className={cn(cls, "cursor-not-allowed bg-muted text-muted-foreground")}>{s.n}</button>
  }
  return (
    <a href={s.url} target="_blank" rel="noopener" aria-label={`Source ${s.n}: ${s.title}`}
      onClick={(e) => onLink(s.n, e, "click")} onAuxClick={(e) => { if (e.button === 1) onLink(s.n, e, "auxclick") }} onContextMenu={(e) => onLink(s.n, e, "contextmenu")}
      className={cn(cls, "transition-colors hover:bg-[#dfe4f2]")}>{s.n}</a>
  )
}
