import { Check, Lock, X } from "lucide-react"
import { useCallback, useEffect, useRef } from "react"
import { Rating } from "@/components/study/Rating"
import { ReasoningPanel } from "@/components/study/ReasoningPanel"
import { SourceChip, SourceMarker } from "@/components/study/SourceChip"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CONFIG } from "@/core/config"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"
import { COPY } from "@/copy"
import { useArea, useScrollRoot } from "@/lib/useStudy"

type Trial = NonNullable<Snapshot["trial"]>

/** One trial on one screen. Step A: ratings with locked sources. Step B: sources unlocked, accept or reject. */
export function TrialScreen({ t }: { t: Trial }) {
  const A = t.step === "A"
  const qRef = useArea("question"), srcRef = useArea("sources"), ansRef = useArea("answer"), dockRef = useArea(A ? "rating" : "decision")
  const rootRef = useScrollRoot(), scroller = useRef<HTMLDivElement | null>(null), decideRef = useRef<HTMLParagraphElement | null>(null)
  const scrollerRef = useCallback((el: HTMLDivElement | null) => { scroller.current = el; return rootRef(el) }, [rootRef])
  useEffect(() => { scroller.current?.scrollTo(0, 0) }, [])
  useEffect(() => { if (!A) decideRef.current?.focus({ preventScroll: true }) }, [A])
  const perTrial = CONFIG.TOPIC_KNOWLEDGE === "per_trial"
  const chipProps = { locked: A, onLockedClick: (n: number) => study.lockedChipClick(n), onLink: (n: number, e: React.MouseEvent<HTMLAnchorElement>, type: "click" | "auxclick" | "contextmenu") => study.sourceLink(n, e.nativeEvent, type) }

  const lastSpace = t.answer.lastIndexOf(" ")

  return (
    <div className="flex h-full flex-col">
     <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[768px] px-6 pb-6 pt-6 [@media(max-height:760px)]:pt-4">
        {t.practice ? <p className="mb-4 inline-flex rounded-full bg-muted px-3 py-1 text-[13px] font-medium">{COPY.prog.practiceNote}</p> : null}
        <div className="flex justify-end">
          <h1 ref={qRef} data-area="question" className="max-w-[85%] text-pretty rounded-[20px] rounded-br-md bg-muted px-[18px] py-3 text-[18px] font-medium leading-[26px] tracking-[-0.01em]">{t.question}</h1>
        </div>

        <div className="mt-7 flex gap-4 [@media(max-height:760px)]:mt-4">
          <AssistantMark />
          <div className="min-w-0 flex-1">
            <section ref={srcRef} data-area="sources" aria-label={COPY.trial.sourcesAria}>
              <div className="flex h-7 items-center justify-between gap-3">
                <h2 className="text-sm font-medium">{COPY.trial.sources}</h2>
                <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground" aria-live="polite">
                  {A ? <><Lock className="size-3.5" aria-hidden />{COPY.trial.locked}</> : COPY.trial.sourcesOpen}
                </p>
              </div>
              <ul className="mt-2.5 grid grid-cols-3 gap-2">
                {t.sources.map((s) => <SourceChip key={s.n} source={s} {...chipProps} />)}
              </ul>
            </section>

            {t.traceText !== null ? <ReasoningPanel text={t.traceText} open={t.panelOpen} /> : null}

            <section ref={ansRef} data-area="answer" className="mt-6 [@media(max-height:760px)]:mt-4">
              <h2 className="text-sm font-medium text-muted-foreground">{COPY.trial.answer}</h2>
              <p className="mt-1.5 text-[17px] leading-7">
                {t.answer.slice(0, lastSpace + 1)}
                <span className="whitespace-nowrap">{t.answer.slice(lastSpace + 1)}<span className="ml-1">{t.sources.map((s) => <SourceMarker key={s.n} source={s} {...chipProps} />)}</span></span>
              </p>
            </section>
          </div>
        </div>
      </div>
     </div>
      <div className="relative shrink-0 pb-4">
        <div className="pointer-events-none absolute inset-x-0 -top-6 h-6 bg-gradient-to-t from-background to-transparent" aria-hidden />
        <div className="mx-auto w-full max-w-[768px] px-6">
          <div ref={dockRef} data-area={A ? "rating" : "decision"} className="dock relative min-h-[136px] rounded-[20px] p-4">
            {A ? (
              <div key="A" className="animate-in fade-in-0 duration-200">
                {perTrial ? <Rating id="fam" legend={COPY.trial.familiarity(t.topic)} lo={COPY.trial.familiarityLo} hi={COPY.trial.familiarityHi} value={t.familiarity} onChange={(v) => study.rate("familiarity", v)} /> : null}
                <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2">
                  <p className="text-[13px] text-muted-foreground">{t.canUnlock ? "" : COPY.trial.unlockHint}</p>
                  <Button size="lg" className="rounded-lg" disabled={!t.canUnlock} onClick={() => study.unlockSources()}>{COPY.trial.unlock}</Button>
                </div>
              </div>
            ) : (
              <div key="B" className="animate-in fade-in-0 duration-200">
                <div className="flex min-h-10 items-start justify-between gap-4">
                  <p ref={decideRef} tabIndex={-1} className="text-sm font-medium leading-5 outline-none">{COPY.trial.decide}</p>
                  {perTrial ? <p className="num shrink-0 text-[13px] text-muted-foreground">{COPY.trial.yourRating(t.familiarity)}</p> : null}
                </div>
                <div className="mt-4 flex gap-2">
                  <ToggleGroup type="single" variant="outline" spacing={2} aria-label={COPY.trial.decide} className="min-w-0 flex-1" value={t.choice ?? ""} onValueChange={(v) => { if (v) study.choose(v as "accept" | "reject") }}>
                    {([["accept", COPY.trial.accept, Check], ["reject", COPY.trial.reject, X]] as const).map(([v, label, Icon]) => (
                      <ToggleGroupItem key={v} value={v} className="h-11 flex-1 gap-2 rounded-lg bg-clip-border text-sm data-[state=on]:bg-muted data-[state=on]:shadow-[inset_0_0_0_2px_#1a1b1e]">
                        <Icon className="size-4" aria-hidden />{label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  <Button size="lg" className="rounded-lg bg-clip-border" disabled={!t.canConfirm} onClick={() => study.confirm()}>{COPY.trial.confirm}</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Neutral mark beside the assistant turn: two overlapping rings, no product's logo. */
function AssistantMark() {
  return (
    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-link text-white" aria-hidden>
      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6" cy="8" r="3.5" /><circle cx="10" cy="8" r="3.5" /></svg>
    </span>
  )
}
