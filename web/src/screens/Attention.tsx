import { useState } from "react"
import { Page } from "@/components/study/Shell"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"
import { COPY } from "@/copy"

export function AttentionScreen({ a }: { a: Snapshot["attention"] }) {
  const [v, setV] = useState<string>(a.value === null ? "" : String(a.value))
  return (
    <Page>
      <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{COPY.attention.h}</h1>
      <fieldset className="mt-6">
        <legend className="text-base leading-[26px] text-foreground/90">{a.prompt}</legend>
        <RadioGroup value={v} onValueChange={setV} className="mt-4 gap-2" aria-label={a.prompt}>
          {a.options.map((o) => (
            <Label key={o.v} htmlFor={`att-${o.v}`} className="flex min-h-12 items-center gap-3 rounded-lg border border-border px-4 py-3 text-[15px] font-normal transition-colors hover:bg-[var(--subtle)] has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-muted">
              <RadioGroupItem id={`att-${o.v}`} value={String(o.v)} />{o.label}
            </Label>
          ))}
        </RadioGroup>
      </fieldset>
      <Button size="lg" className="mt-8 h-12 px-6 text-[15px]" disabled={!v} onClick={() => study.answerAttention(Number(v))}>{COPY.attention.go}</Button>
    </Page>
  )
}
