import { saveToSheets, sheetDiagnosticHints } from '../server.mjs';

// This sends no visitor details and cannot append a row with either script version.
try {
  await saveToSheets({ action: 'check' });
  console.log('OK: deployed script version verified, secret accepted, target tab found, and destination cells editable. No lead was added.');
  console.log('Submit the form once to verify an actual save and PDF download.');
} catch (error) {
  const hints = {
    ...sheetDiagnosticHints,
    SHEETS_NOT_CONFIGURED: 'Set GOOGLE_SHEETS_WEBHOOK_URL and GOOGLE_SHEETS_WEBHOOK_SECRET in .env.',
    SHEETS_INVALID_ENDPOINT: 'Use the Apps Script web app deployment URL ending in /exec.',
    SHEETS_ACCESS_DENIED: 'Set Execute as: Me and Who has access: Anyone on the web app deployment.',
    SHEETS_INVALID_RESPONSE: 'Google returned HTML instead of JSON. Check deployment access and deploy the supplied script.',
    SHEETS_DNS_FAILED: 'This Node process cannot resolve script.google.com. Run this command from your normal Terminal to check outside the restricted environment.',
    SHEETS_NETWORK_FAILED: 'The Node process could not reach Google. Check its network access.',
    SHEETS_TIMEOUT: 'Google did not respond in time. Retry shortly.',
    SHEETS_HTTP_ERROR: 'Google returned an unsuccessful HTTP response. Check the deployment URL and permissions.',
  };
  const code = Object.hasOwn(hints, error.code) ? error.code : 'SHEETS_UNCONFIRMED';
  console.error(`[${code}] ${hints[code] || 'The connection could not be verified.'}`);
  process.exitCode = 1;
}
