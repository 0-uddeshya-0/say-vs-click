import { useEffect } from "react"
import { SaveAlert } from "@/components/study/SaveAlert"
import { Shell } from "@/components/study/Shell"
import { TooltipProvider } from "@/components/ui/tooltip"
import { study } from "@/core/study"
import { COPY } from "@/copy"
import { useStudy } from "@/lib/useStudy"
import { AttentionScreen } from "@/screens/Attention"
import { BlockIntroScreen } from "@/screens/BlockIntro"
import { BlockScaleScreen } from "@/screens/BlockScale"
import { ConsentScreen } from "@/screens/Consent"
import { DebriefScreen } from "@/screens/Debrief"
import { InstructionsScreen } from "@/screens/Instructions"
import { QuestionnaireScreen } from "@/screens/Questionnaire"
import { StatusScreen } from "@/screens/Status"
import { TopicsScreen } from "@/screens/Topics"
import { TrialScreen } from "@/screens/Trial"

export default function App() {
  const s = useStudy()
  useEffect(() => { void study.init() }, [])
  useEffect(() => { if (s.phase !== "trial" && s.phase !== "practice") window.scrollTo(0, 0) }, [s.phase, s.questionnaire.page, s.comprehension.attempt])

  let progressLabel: string | undefined, progressValue: number | undefined
  if (s.phase === "practice") progressLabel = COPY.prog.practice
  else if (s.phase === "trial") { progressLabel = COPY.prog.trial(s.trialNumber, s.trialTotal); progressValue = (s.trialNumber - 1) / (s.trialTotal + s.questionnaire.pages) }
  else if (s.phase === "block_scale") { progressLabel = COPY.block.label(s.block, 2); progressValue = (s.block * 4) / (8 + s.questionnaire.pages) }
  else if (s.phase === "questionnaire") { progressLabel = COPY.q.prog(s.questionnaire.page, s.questionnaire.pages); progressValue = (8 + s.questionnaire.page - 1) / (8 + s.questionnaire.pages) }

  const onTrial = s.phase === "trial" || s.phase === "practice"

  let body
  switch (s.phase) {
    case "gate": body = <StatusScreen h={COPY.gate.h} p={COPY.gate.p} />; break
    case "consent": body = <ConsentScreen code={s.sessionCode} />; break
    case "loading": body = <StatusScreen h={COPY.loading} />; break
    case "closed": body = <StatusScreen h={COPY.closed.h} p={COPY.closed.p} />; break
    case "instructions": body = <InstructionsScreen failed={s.comprehension.failed} />; break
    case "practice_done": body = <StatusScreen h={COPY.after.h} p={COPY.after.p} action={{ label: COPY.after.go, onClick: () => study.nextFromPracticeDone() }} />; break
    case "topics": body = <TopicsScreen topics={s.topics} />; break
    case "practice":
    case "trial": body = s.trial ? <TrialScreen key={`${s.phase}-${s.trialNumber}`} t={s.trial} /> : null; break
    case "block_intro": body = <BlockIntroScreen s={s} />; break
    case "block_scale": body = <BlockScaleScreen key={s.block} scale={s.scale} />; break
    case "attention": body = <AttentionScreen a={s.attention} />; break
    case "questionnaire": body = <QuestionnaireScreen q={s.questionnaire} />; break
    case "debrief": body = <DebriefScreen s={s} />; break
    case "resume": body = <StatusScreen h={COPY.resume.h} p={COPY.resume.p(s.resume.done, s.resume.total)} action={{ label: COPY.resume.go, onClick: () => study.continueSession() }} />; break
    case "failed": body = <StatusScreen h={COPY.failed.h} p={COPY.failed.p} />; break
    case "done": body = <StatusScreen h={COPY.done.h} p={COPY.done.p}>{s.submit === "failed" ? <SaveAlert /> : null}</StatusScreen>; break
    default: body = null
  }
  return <TooltipProvider delayDuration={150}><Shell progressLabel={progressLabel} progressValue={progressValue} fill={onTrial}>{body}</Shell></TooltipProvider>
}
