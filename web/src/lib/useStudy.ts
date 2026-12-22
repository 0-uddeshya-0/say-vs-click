import { useCallback, useSyncExternalStore } from "react"
import { study } from "@/core/study"
import type { Snapshot } from "@/core/types"

export type AreaName = "question" | "answer" | "sources" | "trace" | "rating" | "decision"

/** Current snapshot of the study state machine. */
export function useStudy(): Snapshot {
  return useSyncExternalStore(study.subscribe, study.getSnapshot)
}

/** Ref callback for the scroll container that clips the trial content; exposure of the content areas is measured against it. */
export function useScrollRoot() {
  return useCallback((el: HTMLElement | null) => {
    study.observeRoot(el)
    return () => study.observeRoot(null)
  }, [])
}

/** Ref callback that registers an element for the time-on-screen (exposure) log. React 19 runs the returned cleanup on unmount. */
export function useArea(name: AreaName) {
  return useCallback((el: Element | null) => {
    study.observeArea(name, el)
    return () => study.observeArea(name, null)
  }, [name])
}
