import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { createApp } from '../server.mjs';
import { validateLead } from '../public/validation.js';
import configHandler from '../api/config.mjs';
import leadsHandler from '../api/leads.mjs';

const lead = { name: 'Asha Kumar', phone: '9876543210', email: 'asha@example.com' };
const pdf = Buffer.from('%PDF-1.7\nTest fixture');
async function withApp({ parsedBody = false, requestHandler, ...options }, run) {
  const server = createApp(options);
  const handler = requestHandler || server.listeners('request')[0];
  // Exercise the actual request handler without requiring a listening socket.
  const request = (url, method, body, headers = {}) => new Promise((resolve, reject) => {
    const req = Readable.from(body && !parsedBody ? [Buffer.from(body)] : []);
    if (parsedBody && body) req.body = JSON.parse(body);
    Object.assign(req, { url, method, headers: { host: 'localhost', ...Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])) } });
    req.socket = { remoteAddress: '127.0.0.1' };
    const responseHeaders = new Headers();
    let status = 200;
    const res = {
      headersSent: false,
      setHeader(key, value) { responseHeaders.set(key, String(value)); },
      writeHead(code, values) { status = code; this.headersSent = true; for (const [key, value] of Object.entries(values)) this.setHeader(key, value); },
      end(value) { resolve(new Response(value, { status, headers: responseHeaders })); },
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
  const get = path => request(path, 'GET');
  const post = (body, headers = {}) => request('/api/leads', 'POST', JSON.stringify({ ...body, requestId: randomUUID() }), { 'Content-Type': 'application/json', ...headers });
  await run({ get, post });
}

test('validation accepts international names and 10-digit Indian mobile numbers', () => {
  assert.equal(validateLead(lead).valid, true);
  assert.equal(validateLead({ ...lead, name: '李 明' }).valid, true);
  for (const key of ['name', 'phone', 'email']) assert.equal(validateLead({ ...lead, [key]: '' }).valid, false);
  for (const phone of ['6123456789', '7123456789', '8123456789', '9876543210']) assert.equal(validateLead({ ...lead, phone }).valid, true);
  for (const phone of ['123', 'abcdef1234567', '1234567890123456', '987654321', '98765432101', '5123456789', '0987654321', '+919876543210', '98765 43210', '98765-43210']) assert.equal(validateLead({ ...lead, phone }).valid, false, phone);
  assert.equal(validateLead({ ...lead, email: 'asha@example' }).valid, false);
});

test('PDF is returned only after Sheets confirms saving', async () => {
  let finish;
  let started;
  const saving = new Promise(resolve => started = resolve);
  const confirmation = new Promise(resolve => finish = resolve);
  await withApp({ getCatalogue: async () => pdf, saveLead: async (value) => {
    assert.deepEqual(value, lead); started(); await confirmation;
  } }, async ({ post }) => {
    let completed = false;
    const response = post(lead).then(value => { completed = true; return value; });
    await saving;
    assert.equal(completed, false);
    finish();
    const result = await response;
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('content-type'), 'application/pdf');
    assert.match(result.headers.get('content-disposition'), /attachment/);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), pdf);
  });
});

test('Sheets failure never returns a PDF or pretends submission succeeded', async () => {
  await withApp({ getCatalogue: async () => pdf, saveLead: async () => { throw Error('offline'); } }, async ({ post }) => {
    const response = await post(lead);
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /could not confirm/);
  });
});

test('missing PDF prevents writing a lead', async () => {
  let saved = false;
  await withApp({ getCatalogue: async () => { throw Error('missing'); }, saveLead: async () => { saved = true; } }, async ({ post }) => {
    assert.equal((await post(lead)).status, 503);
    assert.equal(saved, false);
  });
});

test('invalid leads and cross-origin submissions never reach Sheets', async () => {
  let saved = false;
  await withApp({ getCatalogue: async () => pdf, saveLead: async () => { saved = true; } }, async ({ post }) => {
    assert.equal((await post({ ...lead, phone: 'bad' })).status, 400);
    assert.equal((await post({ ...lead, phone: '+919876543210' })).status, 400);
    assert.equal((await post({ ...lead, phone: '5123456789' })).status, 400);
    assert.equal((await post(lead, { Origin: 'https://other.example' })).status, 403);
    assert.equal(saved, false);
  });
});

test('serves form with button initially hidden and refuses arbitrary file paths', async () => {
  await withApp({}, async ({ get }) => {
    const response = await get('/');
    assert.equal(response.status, 200);
    assert.match(await response.text(), /id="download"[^>]* hidden/);
    assert.equal((await get('/.env')).status, 404);
    assert.equal((await get('/server.mjs')).status, 404);
    assert.equal((await get('/Paradise%20-%20Modular%20Furniture.pdf')).status, 404);
    assert.equal((await get('/Paradise%20-%20Office%20Seatings.pdf')).status, 404);
    const config = await (await get('/api/config')).json();
    assert.equal(config.companyName, 'Paradise Furniture');
    assert.match(config.logoUrl, /^https:\/\/res\.cloudinary\.com\//);
  });
});

test('returns the actual combined catalogue after a confirmed save', async () => {
  const catalogue = await readFile(new URL('../assets/catalogue.pdf', import.meta.url));
  await withApp({ saveLead: async () => {} }, async ({ post }) => {
    const response = await post(lead);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-length'), String(catalogue.length));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), catalogue);
  });
});

test('serverless mode accepts a parsed body and returns a small download response only after saving', async () => {
  let saved = false;
  await withApp({ parsedBody: true, catalogueDownloadUrl: '/catalogue.pdf', getCatalogue: async () => { throw Error('Do not load a large PDF into a function'); }, saveLead: async data => { assert.deepEqual(data, lead); saved = true; } }, async ({ post }) => {
    const response = await post(lead);
    assert.equal(saved, true);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, downloadUrl: '/catalogue.pdf' });
  });
  await withApp({ parsedBody: true, catalogueDownloadUrl: '/catalogue.pdf', saveLead: async () => { throw Error('save failed'); } }, async ({ post }) => {
    const response = await post(lead);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).downloadUrl, undefined);
  });
});

test('Vercel entry points serve config and reject invalid submissions without opening a port', async () => {
  await withApp({ requestHandler: configHandler }, async ({ get }) => {
    assert.equal((await get('/api/config')).status, 200);
  });
  await withApp({ requestHandler: leadsHandler, parsedBody: true }, async ({ post }) => {
    assert.equal((await post({ ...lead, phone: '123' })).status, 400);
  });
});
