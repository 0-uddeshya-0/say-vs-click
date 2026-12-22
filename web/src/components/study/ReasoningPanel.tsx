import { ChevronRight } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { COPY } from "@/copy"
import { useArea } from "@/lib/useStudy"
import { study } from "@/core/study"

/** Collapsed disclosure above the answer text (trace condition only). Every toggle is logged with the current step. */
export function ReasoningPanel({ text, open }: { text: string; open: boolean }) {
  const area = useArea("trace")
  return (
    <section className="mt-3" data-area="panel" ref={area}>
      <Collapsible open={open} onOpenChange={(o) => study.panelToggle(o)} className="overflow-hidden rounded-lg border border-border">
        <CollapsibleTrigger className="group flex h-11 w-full items-center gap-2 px-3.5 text-left text-sm font-medium transition-colors hover:bg-[var(--subtle)] focus-visible:-outline-offset-2">
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-90" aria-hidden />
          <span>{COPY.trial.reasoning}</span>
          <span className="text-[13px] font-normal text-muted-foreground">{open ? COPY.trial.reasoningHide : COPY.trial.reasoningShow}</span>
        </CollapsibleTrigger>
        <CollapsibleContent className="data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
          <p className="border-t border-border px-4 py-3 text-[15px] leading-6 text-foreground/90 [@media(max-height:760px)]:py-2.5 [@media(max-height:760px)]:leading-[22px]">{text}</p>
        </CollapsibleContent>
      </Collapsible>
    </section>
  )
}
