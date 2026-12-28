// Add this file to the existing Controldle score web app alongside doPost.
function doGet(event) {
  if (event?.parameter?.summary !== 'yesterday') return controldleSummaryJson({available: false});

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return controldleSummaryJson({available: false});
  try {
    const properties = PropertiesService.getScriptProperties();
    const londonToday = Utilities.formatDate(new Date(), 'Europe/London', 'yyyy-MM-dd');
    const yesterday = new Date(Date.parse(londonToday) - 86400000).toISOString().slice(0, 10);
    const cached = JSON.parse(properties.getProperty('CONTROLDLE_YESTERDAY_SUMMARY') || 'null');
    if (cached?.date === yesterday) return controldleSummaryJson(cached);

    const spreadsheetId = properties.getProperty('CONTROLDLE_SPREADSHEET_ID');
    const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName('Sheet1');
    const rowCount = sheet.getLastRow();
    const rows = rowCount ? sheet.getRange(1, 1, rowCount, 4).getValues() : [];
    const summary = controldleSummarizeScores(rows, yesterday);
    properties.setProperty('CONTROLDLE_YESTERDAY_SUMMARY', JSON.stringify(summary));
    return controldleSummaryJson(summary);
  } catch (error) {
    console.error(error);
    return controldleSummaryJson({available: false});
  } finally {
    lock.releaseLock();
  }
}

function controldleSummaryJson(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function controldleSummarizeScores(rows, date) {
  const firstByPlayer = new Map();
  for (const [submitted, rawScore, rawName, puzzleDate] of rows) {
    if (!(submitted instanceof Date) || !Number.isFinite(submitted.getTime())) continue;
    const player = String(rawName ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-GB');
    const score = String(rawScore ?? '').trim().toUpperCase();
    if (!player || player === 'guest' || !/^[1-6X]$/.test(score)) continue;

    const submittedDate = Utilities.formatDate(submitted, 'Europe/London', 'yyyy-MM-dd');
    const explicitDate = puzzleDate instanceof Date
      ? Utilities.formatDate(puzzleDate, 'Europe/London', 'yyyy-MM-dd')
      : String(puzzleDate ?? '').trim();
    const recordedDate = /^\d{4}-\d{2}-\d{2}$/.test(explicitDate) ? explicitDate : submittedDate;
    if (recordedDate !== date) continue;

    const first = firstByPlayer.get(player);
    if (!first || submitted < first.submitted) firstByPlayer.set(player, {submitted, score});
  }

  const wins = [...firstByPlayer.values()]
    .filter(result => result.score !== 'X')
    .map(result => Number(result.score))
    .sort((a, b) => a - b);
  const middle = Math.floor(wins.length / 2);
  const median = wins.length === 0 ? null : (wins[middle] + wins[Math.floor((wins.length - 1) / 2)]) / 2;
  return {
    date,
    puzzle: (Date.parse(date) - Date.parse('2025-06-09')) / 86400000 + 1,
    played: firstByPlayer.size,
    solved: wins.length,
    median
  };
}
