/* Time away from the page. "Away" = the tab is hidden or the window has lost focus. An absence that begins within two seconds of a click
 * on a source link is counted as time spent with the linked article; after a modified click (Ctrl/Cmd/Shift or middle button,
 * which open the article in the background) the next absence within the same trial counts. What is read there cannot be observed. */
import { isAway } from "./dom.ts";
import type { Log } from "./logger.ts";

export interface Away {
  /** Call after every visibility or focus change. */
  sync(): void;
  linkClicked(source: number, sticky: boolean): void;
  /** Forget a pending link click (trial start and end). */
  reset(): void;
}

export function createAway(d: { now: () => number; log: Log; onEnd: (ms: number, link: number | null) => void }): Away {
  const AWAY: { on: boolean; at: number; link: number | null } = { on: false, at: 0, link: null };
  let linkPending: { source: number; at: number; sticky: boolean } | null = null;
  return {
    sync() {
      const away = isAway();
      if (away && !AWAY.on) {
        AWAY.on = true; AWAY.at = d.now();
        AWAY.link = (linkPending && (linkPending.sticky || d.now() - linkPending.at < 2000)) ? linkPending.source : null; linkPending = null;
        d.log("away_start", { after_link: AWAY.link });
      } else if (!away && AWAY.on) {
        const ms = d.now() - AWAY.at; AWAY.on = false;
        d.onEnd(ms, AWAY.link);
        d.log("away_end", { ms, after_link: AWAY.link });
        if (AWAY.link) d.log("source_link_return", { source: AWAY.link, away_ms: ms });
        AWAY.link = null;
      }
    },
    linkClicked(source, sticky) { linkPending = { source, at: d.now(), sticky }; },
    reset() { linkPending = null; },
  };
}
