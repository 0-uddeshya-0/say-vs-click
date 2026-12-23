import { ExternalLink } from "lucide-react"
import type { MouseEvent } from "react"
import { COPY } from "@/copy"

export interface SourceView { n: number; title: string; domain: string; url: string }
type LinkEvt = MouseEvent<HTMLAnchorElement>

type OnLink = (n: number, e: LinkEvt, type: "click" | "auxclick" | "contextmenu") => void

/** Real link that opens a new tab; left, middle and right click are all reported. */
const linkProps = (s: SourceView, onLink: OnLink) => ({
  href: s.url, target: "_blank", rel: "noopener",
  onClick: (e: LinkEvt) => onLink(s.n, e, "click"),
  onAuxClick: (e: LinkEvt) => { if (e.button === 1) onLink(s.n, e, "auxclick") },
  onContextMenu: (e: LinkEvt) => onLink(s.n, e, "contextmenu"),
})

/** Source rows, shown after the "sources" button is pressed. */
export function SourceList({ sources, onLink }: { sources: SourceView[]; onLink: OnLink }) {
  return (
    <ol className="mt-2 divide-y divide-border rounded-xl border border-border animate-in fade-in-0">
      {sources.map((s) => (
        <li key={s.n}>
          <a {...linkProps(s, onLink)} aria-label={`Source ${s.n}: ${s.title}. ${COPY.trial.sourcesOpen}`} className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-[var(--subtle)]">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{s.domain}</span>
            <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          </a>
        </li>
      ))}
    </ol>
  )
}

/** Small source label under the answer text, named after the article; opens the source directly. */
export function SourceMarker({ source: s, onLink }: { source: SourceView; onLink: OnLink }) {
  return (
    <a {...linkProps(s, onLink)} aria-label={`Source ${s.n}: ${s.title}`}
      className="inline-flex h-6 items-center rounded-md bg-muted px-2 text-xs text-muted-foreground transition-colors hover:bg-[var(--mark)] hover:text-foreground">{s.title}</a>
  )
}
