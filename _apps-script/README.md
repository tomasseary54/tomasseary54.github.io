# Yesterday’s results

The game requests `GET ?summary=yesterday` from its existing score web app after a player completes today’s puzzle. GitHub Pages does not run Apps Script.

1. Open the Apps Script project used by the existing score endpoint. Add `YesterdaySummary.gs` alongside the existing `doPost`. If the project already has a `doGet`, route the `summary=yesterday` query to this handler from that function.
2. Set the `CONTROLDLE_SPREADSHEET_ID` script property to the existing score spreadsheet ID. Keep the source workbook private. In `Sheet1`, columns A-C hold the submission timestamp, score and player name. Column D can hold the submitted `puzzleDate` for greater accuracy near midnight.
3. Update the existing web app deployment so that the website can use the same URL. Check that `?summary=yesterday` returns only the date, puzzle number, players, solvers and solver median. Submit a test score only in a test deployment or test sheet.

The first successful request for a London date stores that day’s snapshot of the previous puzzle. Rows with an explicit puzzle date use that date. Older rows with a typed timestamp use its London calendar day. Generic guest rows are excluded because they cannot be deduplicated to a player. Blank, text-only or invalid timestamps are skipped. Player names and raw rows stay inside Apps Script.
