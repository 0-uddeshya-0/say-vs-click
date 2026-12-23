import { useState } from "react"
import { Footer, Page } from "@/components/study/Shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import { CONFIG } from "@/core/config"
import { study } from "@/core/study"
import { COPY } from "@/copy"
import { ChevronRight } from "lucide-react"

export function ConsentScreen({ code }: { code: string }) {
  const [ok, setOk] = useState(false)
  const c = COPY.consent
  return (
    <>
      <Page>
        <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{c.h}</h1>
        <p className="mt-4 text-base leading-[26px] text-foreground/90">{c.lead}</p>

        <dl className="mt-8 grid grid-cols-3 divide-x divide-border border-y border-border py-4">
          {c.facts.map(([h, p]) => (
            <div key={h} className="px-4 first:pl-0 last:pr-0"><dt className="text-sm font-medium">{h}</dt><dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{p}</dd></div>
          ))}
        </dl>

        <h2 className="mt-12 text-xl font-medium">{c.dataH}</h2>
        <ul className="mt-3 list-disc space-y-2.5 pl-5 text-[15px] leading-relaxed text-foreground/90 marker:text-muted-foreground">
          {c.data.map((d) => <li key={d}>{d}</li>)}
        </ul>

        <Collapsible className="mt-6" onOpenChange={(o) => study.aboutToggle(o)}>
          <CollapsibleTrigger className="group surface flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-link transition-colors hover:bg-[var(--subtle)]">
            <ChevronRight className="size-4 transition-transform duration-200 group-data-[state=open]:rotate-90" aria-hidden />{c.about}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="surface mt-3 space-y-3 rounded-2xl p-5 text-sm leading-relaxed">
              {c.aboutItems(CONFIG.RESEARCHER, CONFIG.EMAIL, code).map(([h, p]) => <p key={h}><span className="font-medium">{h}</span> {p}</p>)}
            </div>
          </CollapsibleContent>
        </Collapsible>

        <div className="mt-10 flex items-start gap-3 rounded-lg bg-muted p-4">
          <Checkbox id="consent" checked={ok} onCheckedChange={(v) => setOk(v === true)} className="mt-0.5" />
          <Label htmlFor="consent" className="text-[15px] font-normal leading-relaxed">{c.check}</Label>
        </div>
        <Button size="lg" className="mt-8 h-12 px-6 text-[15px]" disabled={!ok} onClick={() => { void study.consent() }}>{c.go}</Button>
      </Page>
      <Footer />
    </>
  )
}
