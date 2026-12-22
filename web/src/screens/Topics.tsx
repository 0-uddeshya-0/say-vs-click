import { Rating } from "@/components/study/Rating"
import { Page } from "@/components/study/Shell"
import { Button } from "@/components/ui/button"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"
import { COPY } from "@/copy"

export function TopicsScreen({ topics }: { topics: Snapshot["topics"] }) {
  const done = topics.every((t) => t.value !== null)
  return (
    <Page>
      <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{COPY.topics.h}</h1>
      <p className="mt-4 text-base leading-[26px] text-foreground/90">{COPY.topics.p}</p>
      <div className="mt-6 divide-y divide-border border-y border-border">
        {topics.map((t) => <Rating row key={t.id} id={`topic-${t.id}`} legend={t.topic} lo={COPY.trial.familiarityLo} hi={COPY.trial.familiarityHi} value={t.value} onChange={(v) => study.setTopic(t.id, v)} />)}
      </div>
      <Button size="lg" className="mt-10 h-12 px-6 text-[15px]" disabled={!done} onClick={() => study.startTrials()}>{COPY.topics.go}</Button>
    </Page>
  )
}
