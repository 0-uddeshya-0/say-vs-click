import { Footer, Page } from "@/components/study/Shell"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { CONFIG } from "@/core/config"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"
import { COPY } from "@/copy"

export function DebriefScreen({ s }: { s: Snapshot }) {
  const d = COPY.deb
  const status = s.submit === "saved" ? d.saved : s.submit === "failed" ? d.failed : s.submit === "preview" ? d.preview : d.saving
  const showDl = s.submit === "failed" || s.submit === "preview"
  return (
    <>
      <Page>
        <h1 className="text-balance text-[28px] font-semibold leading-9 tracking-[-0.02em]">{d.h}</h1>
        <p role="status" className="mt-3 text-sm text-muted-foreground">{status}</p>
        <p className="num mt-6 text-lg font-medium">{d.result(s.result.score, s.result.total)}</p>

        <h2 className="mt-10 text-xl font-medium">{d.aboutH}</h2>
        <p className="mt-3 text-[15px] leading-[1.7] text-foreground/90">{d.about(s.traceBlock)}</p>
        {s.submit === "preview" ? null : <>
        <p className="mt-4 text-[15px] leading-[1.7] text-foreground/90">{d.remove(CONFIG.EMAIL)}</p>
        <p className="mt-2 text-[15px]"><span className="font-medium">{d.code}:</span> <code className="rounded-md bg-muted px-1.5 py-0.5 text-sm">{s.sessionCode}</code></p>
        </>}
        <p className="mt-4 text-[15px] leading-[1.7] text-foreground/90">{d.results(CONFIG.EMAIL)}</p>
        <p className="mt-2 text-[15px] leading-[1.7] text-foreground/90">{d.secret}</p>

        {showDl ? (
          <Alert className="mt-8">
            <AlertDescription className="space-y-3">
              <span className="block">{s.submit === "preview" ? d.dlPreview : d.dlP(CONFIG.EMAIL)}</span>
              <span className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => study.downloadJson()}>{s.submit === "preview" ? d.dlRecord : d.dl}</Button>
                {s.submit === "failed" ? <Button variant="outline" onClick={() => study.resend()}>{d.retry}</Button> : null}
              </span>
            </AlertDescription>
          </Alert>
        ) : null}

        <h2 className="mt-12 text-xl font-medium">{d.tableH}</h2>
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">#</TableHead><TableHead>{d.th.q}</TableHead><TableHead>{d.th.key}</TableHead><TableHead>{d.th.ai}</TableHead><TableHead>{d.th.you}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.result.rows.map((r) => (
              <TableRow key={r.index}>
                <TableCell className="num">{r.index}</TableCell>
                <TableCell className="whitespace-normal">{r.question}</TableCell>
                <TableCell>{r.key === "yes" ? d.yes : d.no}</TableCell>
                <TableCell>{r.aiCorrect ? d.aiOk : d.aiWrong}</TableCell>
                <TableCell>{r.youCorrect ? d.youOk : d.youNo}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Page>
      <Footer />
    </>
  )
}
