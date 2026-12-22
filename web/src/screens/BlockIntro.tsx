import { Page } from "@/components/study/Shell"
import { Button } from "@/components/ui/button"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"
import { COPY } from "@/copy"

const PARTS = 2

/** Start of each part of four questions: says whether the Reasoning panel is shown in this part. */
export function BlockIntroScreen({ s }: { s: Snapshot }) {
  const b = COPY.block
  return (
    <Page>
      <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{b.h(s.block, PARTS)}</h1>
      <div className="mt-5 space-y-4 text-base leading-[26px] text-foreground/90">
        <p>{s.trace ? b.trace : s.block > 1 ? b.plainAfter : b.plain}</p>
        <p>{s.block > 1 ? b.same : b.first}</p>
      </div>
      <Button size="lg" className="mt-8 h-12 px-6 text-[15px]" onClick={() => study.startBlock()}>{b.go(s.block)}</Button>
    </Page>
  )
}
