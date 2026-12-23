import { ChevronRight } from "lucide-react"
import { useEffect, useState } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { COPY } from "@/copy"
import { useArea } from "@/lib/useStudy"
import { study } from "@/core/study"

/** Collapsed disclosure above the answer text (trace condition only). Every toggle is logged with the current step. */
export function ReasoningPanel({ text, open }: { text: string; open: boolean }) {
  const area = useArea("trace")
  const [seen] = useState({ done: false })
  return (
    <section className="panel-fade mt-3" data-area="panel" ref={area}>
      <Collapsible open={open} onOpenChange={(o) => study.panelToggle(o)}>
        <CollapsibleTrigger className="group -ml-1 flex h-9 items-center gap-1 rounded-lg px-1 text-[15px] text-muted-foreground transition-colors hover:text-foreground">
          <span>{COPY.trial.reasoning}</span>
          <ChevronRight className="size-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-90" aria-hidden />
        </CollapsibleTrigger>
        <CollapsibleContent className="data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
          <Stream text={text} seen={seen} />
        </CollapsibleContent>
      </Collapsible>
    </section>
  )
}

/** Writes the trace out word by word the first time it is opened; later openings show it at once. */
function Stream({ text, seen }: { text: string; seen: { done: boolean } }) {
  const words = text.split(" ")
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
  const [n, setN] = useState(seen.done || still ? words.length : 0)
  useEffect(() => {
    if (n >= words.length) { seen.done = true; return }
    const id = setTimeout(() => setN(n + 1), 18)
    return () => clearTimeout(id)
  }, [n, words.length, seen])
  return (
    <p className="relative ml-1 border-l-2 border-border pl-4 text-[15px] leading-6 text-muted-foreground">
      {/* The hidden rest keeps the block at full height, so nothing below it moves while the text appears. */}
      {words.slice(0, n).join(" ")}<span className="invisible">{n < words.length ? " " + words.slice(n).join(" ") : ""}</span>
    </p>
  )
}
