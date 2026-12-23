# Launch checklist and log reset

Order matters: the reset comes after the last test submission on the deployed page and before the link goes to the first participant.

## 1. Deploy the script
The site is closed to participants until these steps are done: it asks the script for `api: 10`.
1. Apps Script editor: replace the whole code with `apps-script.gs` (api 10) and save.
2. Run `setupSheets` once. Sheets with an older header are renamed (nothing is deleted), the data sheets are formatted, and `overview`, `answers` and `codebook` are created.
3. Run `selfTest`. The log must end with `SELF TEST PASSED`. It removes its own test rows.
4. Deploy > Manage deployments > edit the existing deployment > Version: **New version** > Deploy. The `/exec` address stays the same.
5. Open the `/exec` address: it must show `"api":10`.

The site is already published: `docs/` holds the build, and the root `index.html` forwards to it, so the study address is unchanged.
The readable sheets are rebuilt from the menu **Study > Refresh views** in the spreadsheet (reload the spreadsheet once to see the menu).

## 2. Test on the live address
1. Complete one run with the panel in the first block and one with the panel in the second block: `?list=0` to `?list=15` fixes the list (odd numbers show the reasoning panel in the first block, even numbers in the second). Both blocks use the same assistant. Add `&reset` to start a fresh session in the same browser (the page removes the word from the address after using it).
2. Check that each run adds one row to `sessions`, eight to `trials`, two to `blocks` and a block of rows to `events`.

## 3. Reset the logs
1. Editor: Run > `resetStudyLogsPreview`. The log lists the data rows per tab and whether the guard is set.
2. Project Settings > Script Properties: add `RESET_CONFIRM` with the value `reset`.
3. Run > `resetStudyLogs`. The log shows the Drive address of an automatic backup copy of the spreadsheet, the rows deleted per tab, `N_STARTED set to 0` and `RESET DONE`.
4. Check the tabs: only the header row is left in `sessions`, `trials`, `trials_partial`, `blocks` and `events`; `items` is unchanged.
5. Delete the backup copy from Drive once it is confirmed to hold test data only.

What the reset does not touch: header rows, the `items` tab, `ADMIN_KEY`, `STUDY_OPEN`. The guard `RESET_CONFIRM` clears itself after each run. Nothing on the web address can start a reset.
The participant counter goes back to 0, so the first real participant receives list 0 and the sixteen lists fill evenly from the start.

## 4. The tester's browser
The page keeps progress under the keys `svc3_session`, `svc3_progress_<id>` and `svc3_final_<id>` in the browser that ran the test. Participants are not affected. To see the page as a new visitor, open it with `?reset` or clear the site data.
