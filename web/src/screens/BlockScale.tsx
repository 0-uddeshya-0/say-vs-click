import { Rating } from "@/components/study/Rating"
import { Page } from "@/components/study/Shell"
import { Button } from "@/components/ui/button"
import { study } from "@/core/study"
import type { Likert, Snapshot } from "@/core/types"
import { COPY } from "@/copy"

/** Trust scale after a part (Hoffman et al., 2023): eight statements, five points, no default. */
export function BlockScaleScreen({ scale }: { scale: Snapshot["scale"] }) {
  const c = COPY.scale
  return (
    <Page>
      <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{c.h}</h1>
      <p className="mt-4 text-base leading-[26px] text-foreground/90">{c.p}</p>
      <div className="mt-6 divide-y divide-border border-y border-border">
        {c.items.map((text, i) => (
          <Rating row key={i} id={`trust-${scale.block}-${i}`} legend={text} lo={c.lo} hi={c.hi} value={scale.answers[i] as Likert | null} onChange={(v) => study.setScale(i, v)} />
        ))}
      </div>
      <div className="mt-10 flex flex-wrap items-center gap-4">
        <Button size="lg" className="h-12 px-6 text-[15px]" disabled={!scale.complete} onClick={() => study.submitScale()}>{c.go}</Button>
        {scale.complete ? null : <p className="text-[13px] text-muted-foreground">{c.hint}</p>}
      </div>
    </Page>
  )
}
