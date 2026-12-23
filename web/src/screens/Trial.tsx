import { Check, X } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Rating } from "@/components/study/Rating"
import { ReasoningPanel } from "@/components/study/ReasoningPanel"
import { Page } from "@/components/study/Shell"
import { SourceList, SourceMarker } from "@/components/study/SourceChip"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CONFIG } from "@/core/config"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"
import { COPY } from "@/copy"
import { useArea, useScrollRoot } from "@/lib/useStudy"

type Trial = NonNullable<Snapshot["trial"]>

/** Same wait and same speed in both conditions, so that the animation is not part of the manipulation. */
const WAIT_MS = 1600, WORD_MS = 45

/** Step A: the question and the familiarity rating on their own page. Step B: the chatbot. */
export function TrialScreen({ t }: { t: Trial }) {
  return t.step === "A" ? <BeforeChat key={t.question} t={t} /> : <Chat key={t.question} t={t} />
}

function BeforeChat({ t }: { t: Trial }) {
  const rateRef = useArea("rating"), rootRef = useScrollRoot()
  const perTrial = CONFIG.TOPIC_KNOWLEDGE === "per_trial"
  return (
    <div ref={rootRef} className="h-full overflow-y-auto">
      <Page>
        {t.practice ? <p className="mb-4 inline-flex rounded-full bg-muted px-3 py-1 text-[13px] font-medium">{COPY.prog.practiceNote}</p> : null}
        <div ref={rateRef} data-area="rating">
          {perTrial ? <Rating id="fam" legend={COPY.trial.familiarity(t.topic)} lo={COPY.trial.familiarityLo} hi={COPY.trial.familiarityHi} value={t.familiarity} onChange={(v) => study.rate("familiarity", v)} /> : null}
          <div className="mt-10 flex items-center gap-4">
            <Button size="lg" className="h-12 rounded-lg px-6 text-[15px]" disabled={!t.canUnlock} onClick={() => study.unlockSources()}>{COPY.trial.unlock}</Button>
            <p className="text-[13px] text-muted-foreground">{t.canUnlock ? "" : COPY.trial.unlockHint}</p>
          </div>
        </div>
      </Page>
    </div>
  )
}

/** Waits, then reveals the answer word by word. Returns the number of words shown, or -1 while waiting. */
function useReveal(total: number) {
  const [shown, setShown] = useState(-1)
  useEffect(() => {
    if (shown >= total) { study.answerShown(); return }
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
    const id = setTimeout(() => setShown(still ? total : shown + 1), shown < 0 ? WAIT_MS : still ? 0 : WORD_MS)
    return () => clearTimeout(id)
  }, [shown, total])
  return shown
}

function Chat({ t }: { t: Trial }) {
  const words = t.answer.split(" ")
  const shown = useReveal(words.length)
  const [listOpen, setListOpen] = useState(false)
  const waiting = shown < 0, done = shown >= words.length
  const qRef = useArea("question"), ansRef = useArea("answer"), srcRef = useArea("sources"), dockRef = useArea("decision")
  const rootRef = useScrollRoot(), decideRef = useRef<HTMLParagraphElement | null>(null)
  const scrollerRef = useCallback((el: HTMLDivElement | null) => rootRef(el), [rootRef])
  useEffect(() => { if (done) decideRef.current?.focus({ preventScroll: true }) }, [done])
  const chipProps = { onLink: (n: number, e: React.MouseEvent<HTMLAnchorElement>, type: "click" | "auxclick" | "contextmenu") => study.sourceLink(n, e.nativeEvent, type) }
  const trace = t.traceText !== null

  return (
    <div className="flex h-full flex-col">
      <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[768px] px-6 pb-8 pt-6">
          <div className="mb-6 flex items-center gap-6 border-b border-border">
            <span className="-mb-px border-b-2 border-foreground pb-2.5 text-sm font-medium">{COPY.trial.tab}</span>
            {t.practice ? <span className="mb-2 ml-auto rounded-full bg-muted px-3 py-1 text-[13px] font-medium">{COPY.prog.practiceNote}</span> : null}
          </div>
          <div className="flex justify-end">
            <h1 ref={qRef} data-area="question" className="max-w-[80%] text-pretty rounded-[22px] bg-muted px-5 py-2.5 text-base leading-6 animate-in fade-in-0 slide-in-from-bottom-2 duration-300">{t.question}</h1>
          </div>

          <div className="mt-6">
            {waiting ? (
              <p role="status" className="status-shimmer text-[15px]">{COPY.trial.working}</p>
            ) : (
              <>
                {trace ? <ReasoningPanel text={t.traceText!} open={t.panelOpen} /> : null}
                <section ref={ansRef} data-area="answer" aria-label={COPY.trial.answer} aria-busy={!done} className="mt-3">
                  <p className="answer-text text-[18px] leading-[30px]">{words.slice(0, shown).join(" ")}</p>
                  {done ? <p className="mt-1.5 flex flex-wrap gap-1.5 animate-in fade-in-0">{t.sources.map((s) => <SourceMarker key={s.n} source={s} {...chipProps} />)}</p> : null}
                </section>
                {done ? (
                  <section ref={srcRef} data-area="sources" aria-label={COPY.trial.sourcesAria} className="mt-4 animate-in fade-in-0 duration-300">
                    <button type="button" aria-expanded={listOpen} onClick={() => { study.sourcesToggle(!listOpen); setListOpen(!listOpen) }}
                      className="-ml-2 inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                      <span className="flex -space-x-1.5" aria-hidden>{t.sources.map((s) => <span key={s.n} className="flex size-5 items-center justify-center rounded-full border border-background bg-muted text-[10px] font-semibold text-foreground">{s.title[0]}</span>)}</span>
                      {COPY.trial.sourcesCount(t.sources.length)}
                    </button>
                    {listOpen ? <div ref={(el) => el?.scrollIntoView?.({ block: "nearest", behavior: "smooth" })}><SourceList sources={t.sources} {...chipProps} /></div> : null}
                  </section>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
      <div className="relative shrink-0 pb-4">
        <div className="mx-auto w-full max-w-[768px] px-6">
          <div ref={dockRef} data-area="decision" className="dock min-h-[112px] rounded-[20px] p-4">
            {done ? (
              <div className="animate-in fade-in-0 duration-200">
                <p ref={decideRef} tabIndex={-1} className="text-sm font-medium leading-5 outline-none">{COPY.trial.decide}</p>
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
            ) : <p className="flex h-20 items-center justify-center text-[13px] text-muted-foreground">{COPY.trial.writing}</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

