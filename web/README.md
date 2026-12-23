# Study site (say-vs-click), web app

React 19, TypeScript, Vite, Tailwind v4 and shadcn/ui. The study logic lives in `src/core` (framework free, documented in `src/core/API.md`), the interface in `src/screens` and `src/components/study`.

## Commands

| Command | Effect |
|---|---|
| `npm install` | Installs dependencies. |
| `npm run dev` | Development server. |
| `npm run build` | Type-checks and builds the static site into `../docs` (GitHub Pages, branch main, folder /docs). The build empties `../docs`. |
| `node --test tests/` | Runs the core tests (design rotation, session flow, logging, recovery, questionnaire, payload, Apps Script columns). |
| `npx tsc --noEmit -p tsconfig.app.json` | Type check only. |

## Configuration

`src/core/config.ts`: `ENDPOINT_URL` (the default is the production address, so `npm run dev` and `npm run build` talk to the real sheet; for local trials start with `VITE_ENDPOINT_URL=` empty to get preview mode), `TOPIC_KNOWLEDGE` (`per_trial` or `pre_task`), `DEVICE_GATE`, `STUDY_VERSION`, researcher name and e-mail.

## Data endpoint

`../apps-script.gs` (api 10) is deployed as a Google Apps Script web app bound to the sheet. Api 10 uses strict headers: `setupSheets` renames sheets written by an older version, and the web app needs a new deployment version after each change to the script.

## Design

`PRODUCT.md` and `DESIGN.md` state the product register, tokens, layout and motion rules. The interface follows the familiar answer-page pattern (narrow column, question as heading, numbered source list under the answer, prose answer) without any vendor mark, colour or typeface.

## Items

`src/data/items.json` is generated from the 16 item bank plus one practice item. Sources are Wikipedia permalinks (`oldid`) pinned to the revision current on 2026-11-17 23:59 UTC.
