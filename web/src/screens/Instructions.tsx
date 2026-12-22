import { useState } from "react"
import { Page } from "@/components/study/Shell"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { study } from "@/core/study"
import { COPY } from "@/copy"

function Check({ id, q, opts, value, onChange }: { id: string; q: string; opts: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="mt-6">
      <legend className="text-[15px] font-medium">{q}</legend>
      <RadioGroup value={value} onValueChange={onChange} className="mt-3 gap-2" aria-label={q}>
        {opts.map(([v, label]) => (
          <Label key={v} htmlFor={`${id}-${v}`} className="flex min-h-12 items-center gap-3 rounded-lg border border-border px-4 py-3 text-[15px] font-normal transition-colors hover:bg-[var(--subtle)] has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-muted">
            <RadioGroupItem id={`${id}-${v}`} value={v} />{label}
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  )
}

export function InstructionsScreen({ failed }: { failed: boolean }) {
  const [k1, setK1] = useState(""), [k2, setK2] = useState("")
  const i = COPY.ins
  return (
    <Page>
      <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{i.h}</h1>
      <div className="mt-5 space-y-4 text-base leading-[26px] text-foreground/90">{i.p.map((t) => <p key={t}>{t}</p>)}</div>
      <h2 className="mt-12 text-lg font-semibold">{i.checkH}</h2>
      <Check id="k1" q={i.k1} opts={i.k1o} value={k1} onChange={setK1} />
      <Check id="k2" q={i.k2} opts={i.k2o} value={k2} onChange={setK2} />
      {failed ? <Alert variant="destructive" className="mt-6"><AlertDescription>{i.err}</AlertDescription></Alert> : null}
      <Button size="lg" className="mt-8 h-12 px-6 text-[15px]" disabled={!k1 || !k2} onClick={() => { study.answerComprehension(k1, k2); setK1(""); setK2("") }}>{i.go}</Button>
    </Page>
  )
}
