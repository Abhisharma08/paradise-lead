import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { saveToSheets } from '../server.mjs';

const script = await readFile(new URL('../google-apps-script/Code.gs', import.meta.url), 'utf8');
const settings = { endpoint: 'https://script.google.com/macros/s/example/exec', secret: 'test-secret' };

function simulateScript({ secret = 'test-secret', tabExists = true, canEdit = true, accessFails = false } = {}) {
  let writes = 0;
  const sheet = {
    getSheetId: () => 0, getLastRow: () => 0, getMaxRows: () => 1000,
    appendRow: () => { writes++; },
    getRange: () => {
      const range = { canEdit: () => canEdit, setNumberFormat: () => range, setValues: () => { writes++; return range; }, setValue: () => { writes++; return range; } };
      return range;
    },
  };
  const context = vm.createContext({
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: body => ({ setMimeType: () => JSON.parse(body) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, hasLock: () => false, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => key === 'WEBHOOK_SECRET' ? secret : null }) },
    SpreadsheetApp: { openById: () => { if (accessFails) throw Error('private Google error'); return { getSheets: () => tabExists ? [sheet] : [] }; }, flush() {} },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
  });
  vm.runInContext(script, context);
  return { call: data => context.doPost({ postData: { contents: JSON.stringify(data) } }), writes: () => writes };
}

test('Apps Script connection check reports exact failures without adding leads', () => {
  for (const [options, expected] of [
    [{ secret: null }, 'SECRET_NOT_CONFIGURED'],
    [{ secret: 'different' }, 'SECRET_MISMATCH'],
    [{ accessFails: true }, 'SHEET_ACCESS_FAILED'],
    [{ tabExists: false }, 'SHEET_TAB_NOT_FOUND'],
    [{ canEdit: false }, 'SHEET_NOT_EDITABLE'],
  ]) {
    const script = simulateScript(options);
    const result = script.call({ action: 'check', secret: 'test-secret' });
    assert.equal(result.success, false);
    assert.equal(result.code, expected);
    assert.equal(result.version, 'catalogue-v2');
    assert.equal(script.writes(), 0);
  }
  const script = simulateScript();
  const result = script.call({ action: 'check', secret: 'test-secret' });
  assert.equal(result.success, true);
  assert.equal(result.checked, true);
  assert.equal(script.writes(), 0);
});

test('server preserves safe diagnostic codes and detects an old deployment', async () => {
  for (const [response, expected] of [
    [{ success: false, code: 'SECRET_MISMATCH' }, 'SECRET_MISMATCH'],
    [{ success: false, code: 'SHEET_TAB_NOT_FOUND' }, 'SHEET_TAB_NOT_FOUND'],
    [{ success: false }, 'SHEETS_OLD_DEPLOYMENT'],
    [{ success: false, code: 'untrusted upstream text' }, 'SHEETS_OLD_DEPLOYMENT'],
    [{ success: true }, 'SHEETS_OLD_DEPLOYMENT'],
  ]) {
    await assert.rejects(saveToSheets({ action: 'check' }, undefined, { ...settings, fetchImpl: async () => Response.json(response) }), { code: expected });
  }
  await saveToSheets({ action: 'check' }, undefined, { ...settings, fetchImpl: async (_url, request) => {
    const payload = JSON.parse(request.body);
    assert.equal(payload.action, 'check');
    assert.equal(payload.secret, settings.secret);
    assert.equal(payload.name, undefined);
    return Response.json({ success: true, checked: true, version: 'catalogue-v2' });
  } });
});

test('server distinguishes network failures, access denial, and HTML responses', async () => {
  await assert.rejects(saveToSheets({ action: 'check' }, undefined, { ...settings, fetchImpl: async () => { throw Object.assign(new Error('network'), { cause: { code: 'ENOTFOUND' } }); } }), { code: 'SHEETS_DNS_FAILED' });
  await assert.rejects(saveToSheets({ action: 'check' }, undefined, { ...settings, fetchImpl: async () => new Response('', { status: 403 }) }), { code: 'SHEETS_ACCESS_DENIED' });
  await assert.rejects(saveToSheets({ action: 'check' }, undefined, { ...settings, fetchImpl: async () => new Response('<html>Sign in</html>') }), { code: 'SHEETS_INVALID_RESPONSE' });
});
