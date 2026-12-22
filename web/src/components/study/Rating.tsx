import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Likert } from "@/core/types"
import { cn } from "@/lib/utils"

interface Props {
  id: string
  legend: string
  lo: string
  hi: string
  value: Likert | null
  onChange: (v: Likert) => void
  disabled?: boolean
  className?: string
  /** Statement on the left, scale on the right. */
  row?: boolean
}

const WIDTH = "calc(5 * 2.5rem + 4 * 0.375rem)"

/** Five-point scale with end labels and no default. Re-clicking the selected value keeps it (a rating cannot be cleared). */
export function Rating({ id, legend, lo, hi, value, onChange, disabled, className, row }: Props) {
  return (
    <div className={cn("min-w-0", row && "flex items-center justify-between gap-6 py-4", className)}>
      <p id={`${id}-l`} className={cn("text-sm font-medium leading-5 text-pretty text-foreground", row && "max-w-[400px]")}>{legend}</p>
      <div className="shrink-0" style={{ width: WIDTH }}>
        <ToggleGroup type="single" variant="outline" spacing={1.5} aria-labelledby={`${id}-l`} disabled={disabled} className={row ? "" : "mt-2"}
          value={value === null ? "" : String(value)} onValueChange={(v) => { if (v) onChange(Number(v) as Likert) }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <ToggleGroupItem key={n} value={String(n)} aria-label={`${n} of 5${n === 1 ? `, ${lo.toLowerCase()}` : n === 5 ? `, ${hi.toLowerCase()}` : ""}`}
              className="num size-10 rounded-full text-sm data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{n}</ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="mt-1 flex justify-between text-xs text-muted-foreground" aria-hidden>
          <span>{lo}</span><span>{hi}</span>
        </div>
      </div>
    </div>
  )
}
