import { Page } from "@/components/study/Shell"
import { Button } from "@/components/ui/button"

/** Plain message screen (closed, failed, done, gate, resume, practice done). */
export function StatusScreen({ h, p, action, children }: { h: string; p?: string; action?: { label: string; onClick: () => void }; children?: React.ReactNode }) {
  return (
    <Page>
      <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{h}</h1>
      {p ? <p className="mt-4 text-base leading-[26px] text-foreground/90">{p}</p> : null}
      {children}
      {action ? <Button size="lg" className="mt-8 h-12 px-6 text-[15px]" onClick={action.onClick}>{action.label}</Button> : null}
    </Page>
  )
}
