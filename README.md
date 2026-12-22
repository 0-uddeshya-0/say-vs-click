# say-vs-click

Online study for a master's thesis at Hochschule Neu-Ulm (HNU): source checking and stated trust with cited AI answers, with and without a reasoning panel.

| Path | Content |
|---|---|
| `web/` | Source of the study page (React, TypeScript). See `web/README.md`. |
| `docs/` | Built page served by GitHub Pages. The root `index.html` forwards to it. |
| `apps-script.gs` | Data endpoint (Google Apps Script bound to a Google Sheet). |
| `analysis.R` | Analysis of H1a, H1b, H2 and H3 from the downloaded sheets. |
| `web/LAUNCH.md` | Deployment, test and log reset, in order. |

Other files in the root belong to the earlier version 2.5 and are not used by the current study.

## Review link

`https://0-uddeshya-0.github.io/say-vs-click/?preview` runs the whole study without contacting the data endpoint. Nothing is saved or sent, no participant number is used, and the record of the run can be downloaded at the end. This link is for review only, not for recruitment.
