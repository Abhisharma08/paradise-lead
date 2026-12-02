/** Set WEBHOOK_SECRET in Project Settings > Script properties. */
function doPost(e) {
  const reply = function (body) {
    body.version = 'catalogue-v2';
    return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
  };
  const lock = LockService.getScriptLock();
  let failureCode = 'INVALID_REQUEST';
  try {
    const props = PropertiesService.getScriptProperties();
    const expected = props.getProperty('WEBHOOK_SECRET');
    const data = JSON.parse(e.postData.contents);
    if (!expected) return reply({ success: false, code: 'SECRET_NOT_CONFIGURED' });
    if (data.secret !== expected) return reply({ success: false, code: 'SECRET_MISMATCH' });
    // Authenticated connection check: reads permissions only, never adds a row.
    if (data.action === 'check') {
      failureCode = 'SHEET_ACCESS_FAILED';
      const target = getLeadSheet_(props);
      if (!target) return reply({ success: false, code: 'SHEET_TAB_NOT_FOUND' });
      failureCode = 'SHEET_ACCESS_FAILED';
      const nextRow = Math.min(target.getLastRow() + 1, target.getMaxRows());
      if (!target.getRange(nextRow, 1, 1, 4).canEdit()) return reply({ success: false, code: 'SHEET_NOT_EDITABLE' });
      return reply({ success: true, checked: true });
    }
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    if (!name || name.length > 100 || !/^[6-9][0-9]{9}$/.test(phone) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ success: false, code: 'INVALID_LEAD' });
    if (typeof data.requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.requestId)) return reply({ success: false, code: 'INVALID_REQUEST_ID' });
    failureCode = 'SHEET_BUSY';
    lock.waitLock(15000);
    const cache = CacheService.getScriptCache();
    const key = 'lead:' + data.requestId;
    if (cache.get(key)) return reply({ success: true });
    failureCode = 'SHEET_ACCESS_FAILED';
    const sheet = getLeadSheet_(props);
    if (!sheet) return reply({ success: false, code: 'SHEET_TAB_NOT_FOUND' });
    failureCode = 'SHEET_WRITE_FAILED';
    if (sheet.getLastRow() === 0) sheet.appendRow(['Name', 'Phone Number', 'Email ID', 'Submission Date & Time']);
    const row = sheet.getLastRow() + 1;
    // Plain text preserves phone numbers and blocks spreadsheet formulas.
    const safe = function (value) { return /^[=+\-@\t\r]/.test(value) ? "'" + value : value; };
    sheet.getRange(row, 1, 1, 3).setNumberFormat('@').setValues([[safe(name), safe(phone), safe(email)]]);
    sheet.getRange(row, 4).setValue(new Date()).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    SpreadsheetApp.flush();
    // A cache outage must not report a completed Sheet write as a failed save.
    try { cache.put(key, 'saved', 21600); } catch (ignored) {}
    return reply({ success: true });
  } catch (error) {
    return reply({ success: false, code: failureCode });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function getLeadSheet_(props) {
  const book = SpreadsheetApp.openById(props.getProperty('SHEET_ID') || '1aughCUgEEjGmr56VgpEN9hWVRjq59LrwQBN2tkM-N5g');
  const tabId = Number(props.getProperty('SHEET_TAB_ID') || '0');
  return book.getSheets().find(function (tab) { return tab.getSheetId() === tabId; });
}
