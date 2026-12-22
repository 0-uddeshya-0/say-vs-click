import { Page } from "@/components/study/Shell"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"
import { COPY, QFIELDS } from "@/copy"
import { cn } from "@/lib/utils"

type Q = Snapshot["questionnaire"]

function Field({ name, value, missing }: { name: string; value: string | number | string[] | undefined; missing: boolean }) {
  const f = QFIELDS[name]
  if (!f) return null
  const id = `q-${name}`
  return (
    <div className={cn("rounded-2xl py-1", missing && "bg-destructive/5 px-4 py-3 -mx-4")} data-missing={missing || undefined}>
      <Label id={`${id}-l`} htmlFor={f.kind === "open" ? id : undefined} className="text-[15px] font-medium leading-snug">
        {f.label}{f.optional ? <span className="ml-2 font-normal text-muted-foreground">({COPY.q.optional})</span> : null}
      </Label>
      {f.hint ? <p className="mt-1 text-[13px] text-muted-foreground">{f.hint}</p> : null}
      {f.kind === "open" ? (
        <Textarea id={id} rows={3} maxLength={600} value={typeof value === "string" ? value : ""} onChange={(e) => study.setAnswer(name, e.target.value)} className="mt-3 min-h-24 resize-y rounded-xl bg-card text-[15px]" aria-invalid={missing || undefined} />
      ) : (
        <ToggleGroup type="single" variant="outline" spacing={1.5} aria-labelledby={`${id}-l`} className="mt-3 flex-wrap" value={value === undefined || value === "" ? "" : String(value)}
          onValueChange={(v) => { if (v) study.setAnswer(name, name === "attention_q" ? Number(v) : v) }}>
          {f.opts!.map(([v, label]) => (
            <ToggleGroupItem key={v} value={v} className="h-10 rounded-lg px-2 text-sm data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{label}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {missing ? <p className="mt-2 text-[13px] text-destructive">{COPY.q.missOne}</p> : null}
    </div>
  )
}

export function QuestionnaireScreen({ q }: { q: Q }) {
  const idx = q.page - 1   // the core numbers pages from 1
  const last = q.page >= q.pages
  return (
    <Page>
      <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{COPY.q.titles[idx] ?? COPY.q.tag}</h1>
      <div className="mt-8 space-y-8">
        {q.fields.map((name) => <Field key={name} name={name} value={q.answers[name]} missing={q.missing.includes(name)} />)}
      </div>
      {q.missing.length ? <Alert variant="destructive" className="mt-8"><AlertDescription>{q.missing.length > 1 ? COPY.q.missMany : COPY.q.missOne}</AlertDescription></Alert> : null}
      <div className="mt-10 flex items-center gap-3">
        {idx > 0 ? <Button variant="ghost" size="lg" className="h-12 px-5 text-[15px]" onClick={() => study.prevPage()}>{COPY.q.back}</Button> : null}
        <Button size="lg" className="h-12 px-6 text-[15px]" onClick={() => study.nextPage()}>{last ? COPY.q.finish : COPY.q.next}</Button>
      </div>
    </Page>
  )
}
