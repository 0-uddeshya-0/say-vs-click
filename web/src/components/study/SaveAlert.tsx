import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { CONFIG } from "@/core/config"
import { study } from "@/core/study"
import { COPY } from "@/copy"

/** Shown when the final record could not be sent: download as a file, or try again. */
export function SaveAlert() {
  const d = COPY.deb
  return (
    <Alert className="mt-8">
      <AlertDescription className="space-y-3">
        <span className="block">{d.failed} {d.dlP(CONFIG.EMAIL)}</span>
        <span className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => study.downloadJson()}>{d.dl}</Button>
          <Button variant="outline" onClick={() => study.resend()}>{d.retry}</Button>
        </span>
      </AlertDescription>
    </Alert>
  )
}
