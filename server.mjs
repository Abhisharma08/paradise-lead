import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateLead } from './public/validation.js';
import { company } from './config.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/validation.js', ['validation.js', 'text/javascript; charset=utf-8']],
]);

export const sheetDiagnosticHints = Object.freeze({
  SECRET_NOT_CONFIGURED: 'Apps Script has no WEBHOOK_SECRET script property. Set it in the project used by this deployment.',
  SECRET_MISMATCH: 'The deployed script received a different secret. Match WEBHOOK_SECRET to GOOGLE_SHEETS_WEBHOOK_SECRET in .env, then restart Node.',
  SHEET_ACCESS_FAILED: 'The script cannot open the spreadsheet. Check SHEET_ID and authorize the script with an account that can edit that Sheet.',
  SHEET_TAB_NOT_FOUND: 'The configured tab does not exist. Set SHEET_TAB_ID to the gid from the destination tab URL (default: 0).',
  SHEET_NOT_EDITABLE: 'The script account cannot edit the destination cells. Check Editor access and protected ranges.',
  SHEET_WRITE_FAILED: 'The Sheet opened but writing failed. Check protected ranges, available rows, and Google quotas.',
  SHEET_BUSY: 'The Sheet is busy. Wait briefly and retry.',
  INVALID_LEAD: 'The script rejected the fields. Use a name, a 10-digit Indian mobile number, and a valid email.',
  INVALID_REQUEST_ID: 'The deployed script rejected the request ID. Refresh the webpage.',
  INVALID_REQUEST: 'The deployed script could not read the request. Deploy the supplied Code.gs.',
  SHEETS_OLD_DEPLOYMENT: 'The endpoint is running code without the diagnostic check. Replace Apps Script with the current Code.gs and update the deployment to a New version.',
});

export async function saveToSheets(lead, requestId, { endpoint = process.env.GOOGLE_SHEETS_WEBHOOK_URL, secret = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET, fetchImpl = fetch } = {}) {
  if (!endpoint || !secret) throw Object.assign(new Error('Sheets is not configured'), { code: 'SHEETS_NOT_CONFIGURED' });
  let url;
  try { url = new URL(endpoint); } catch { throw Object.assign(new Error('Invalid Sheets endpoint'), { code: 'SHEETS_INVALID_ENDPOINT' }); }
  if (url.protocol !== 'https:' || url.hostname !== 'script.google.com' || !url.pathname.endsWith('/exec')) throw Object.assign(new Error('Invalid Sheets endpoint'), { code: 'SHEETS_INVALID_ENDPOINT' });
  let response;
  try { response = await fetchImpl(url, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...lead, requestId, secret }),
    signal: AbortSignal.timeout(30000),
  }); } catch (error) {
    const code = error.cause?.code;
    throw Object.assign(new Error('Sheets connection failed'), { code: code === 'ENOTFOUND' || code === 'EAI_AGAIN' ? 'SHEETS_DNS_FAILED' : error.name === 'TimeoutError' ? 'SHEETS_TIMEOUT' : 'SHEETS_NETWORK_FAILED' });
  }
  if (!response.ok) throw Object.assign(new Error('Sheets HTTP error'), { code: response.status === 401 || response.status === 403 ? 'SHEETS_ACCESS_DENIED' : 'SHEETS_HTTP_ERROR' });
  let result;
  try { result = await response.json(); } catch { throw Object.assign(new Error('Sheets returned a non-JSON response'), { code: 'SHEETS_INVALID_RESPONSE' }); }
  if (result?.success !== true) {
    const code = Object.hasOwn(sheetDiagnosticHints, result?.code) ? result.code : lead.action === 'check' ? 'SHEETS_OLD_DEPLOYMENT' : 'SHEETS_REJECTED';
    throw Object.assign(new Error('Sheets rejected the submission'), { code });
  }
  if (lead.action === 'check' && (result.version !== 'catalogue-v2' || result.checked !== true)) throw Object.assign(new Error('Diagnostic check not supported'), { code: 'SHEETS_OLD_DEPLOYMENT' });
}

async function loadCatalogue() {
  const pdf = await readFile(resolve(root, process.env.CATALOGUE_PATH || 'assets/catalogue.pdf'));
  if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Catalogue must be a PDF');
  return pdf;
}

export function createApp({ saveLead = saveToSheets, getCatalogue = loadCatalogue, catalogueDownloadUrl = null } = {}) {
  const attempts = new Map();
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const json = (code, body) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (req.method === 'GET' && path === '/api/config') {
        return json(200, { companyName: process.env.COMPANY_NAME || company.name, logoUrl: process.env.LOGO_URL || company.logoUrl });
      }
      if (req.method === 'POST' && path === '/api/leads') {
        const origin = req.headers.origin;
        if (origin) {
          const source = new URL(origin);
          if (!['http:', 'https:'].includes(source.protocol) || source.host !== req.headers.host) return json(403, { error: 'Please submit the form from this website.' });
        }
        if (!req.headers['content-type']?.startsWith('application/json')) return json(415, { error: 'Expected a JSON submission.' });
        const now = Date.now();
        for (const [key, value] of attempts) if (value.expires < now) attempts.delete(key);
        // Use the socket address, not a visitor-controlled forwarding header.
        const ip = req.socket.remoteAddress;
        const attempt = attempts.get(ip) || { count: 0, expires: now + 15 * 60 * 1000 };
        if (attempt.count >= 10 || attempts.size >= 10000 && !attempts.has(ip)) {
          res.setHeader('Retry-After', '900');
          return json(429, { error: 'Too many attempts. Please try again in 15 minutes.' });
        }
        attempt.count++;
        attempts.set(ip, attempt);
        // Vercel may have already parsed the request body before invoking us.
        let raw = req.body === undefined ? '' : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        if (Buffer.byteLength(raw) > 8192) return json(413, { error: 'Submission is too large.' });
        if (req.body === undefined) {
          for await (const chunk of req) {
            raw += chunk;
            if (Buffer.byteLength(raw) > 8192) return json(413, { error: 'Submission is too large.' });
          }
        }
        let data;
        try { data = JSON.parse(raw); } catch { return json(400, { error: 'Invalid submission.' }); }
        if (!data || typeof data !== 'object' || Array.isArray(data)) return json(400, { error: 'Invalid submission.' });
        const { lead, valid, errors } = validateLead(data);
        if (!valid) return json(400, { error: 'Please check all three fields.', fields: errors });
        if (typeof data.requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.requestId)) return json(400, { error: 'Please refresh the page and try again.' });
        // Check the PDF first so missing assets never create an unusable lead submission.
        let pdf;
        try { if (!catalogueDownloadUrl) pdf = await getCatalogue(); } catch {
          return json(503, { error: 'The catalogue is temporarily unavailable. Please try again later.' });
        }
        try { await saveLead(lead, data.requestId); } catch (error) {
          // Fixed diagnostic codes only: never log visitor data, secrets, or URLs.
          const messages = {
            ...sheetDiagnosticHints,
            SHEETS_NOT_CONFIGURED: 'Set the webhook URL and secret in .env, then restart the server.',
            SHEETS_INVALID_ENDPOINT: 'Use the Apps Script deployment URL ending in /exec.',
            SHEETS_DNS_FAILED: 'Cannot resolve script.google.com. Check network access for the Node process.',
            SHEETS_TIMEOUT: 'Google did not respond within 30 seconds.',
            SHEETS_NETWORK_FAILED: 'Cannot connect to Google. Check network access for the Node process.',
            SHEETS_ACCESS_DENIED: 'Deploy the web app with Execute as Me and Who has access: Anyone.',
            SHEETS_HTTP_ERROR: 'Google returned an unsuccessful HTTP response. Check the deployment.',
            SHEETS_INVALID_RESPONSE: 'Expected JSON from doPost. Check access settings and deploy the current script version.',
            SHEETS_REJECTED: 'Check that WEBHOOK_SECRET matches .env, and that the script owner can write to the configured Sheet and tab.',
          };
          const code = Object.hasOwn(messages, error?.code) ? error.code : 'SHEETS_UNCONFIRMED';
          console.error(`[${code}] ${messages[code] || 'Sheets did not confirm the submission.'}`);
          return json(503, { error: 'We could not confirm your details were saved. Please try again.' });
        }
        // Vercel delivers large PDFs as static assets, outside function limits.
        // The build verifies and copies this file before deployment succeeds.
        if (catalogueDownloadUrl) return json(200, { success: true, downloadUrl: catalogueDownloadUrl });
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="catalogue.pdf"',
          'Content-Length': pdf.length,
          'Cache-Control': 'no-store',
        });
        return res.end(pdf);
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && staticFiles.has(path)) {
        const [file, type] = staticFiles.get(path);
        const contents = await readFile(resolve(root, 'public', file));
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
        return res.end(req.method === 'HEAD' ? undefined : contents);
      }
      json(404, { error: 'Not found.' });
    } catch {
      if (!res.headersSent) json(500, { error: 'Something went wrong. Please try again.' });
      else res.end();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, () => console.log(`Catalogue form: http://localhost:${port}`));
}
