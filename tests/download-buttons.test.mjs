import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { validateLead } from '../public/validation.js';
import { catalogues } from '../config.mjs';

const source = (await readFile(new URL('../public/app.js', import.meta.url), 'utf8')).replace(/^import .*\n/, '');

function screen(submitResponse) {
  const element = () => ({ hidden: false, textContent: '', dataset: {}, listeners: {},
    addEventListener(event, callback) { this.listeners[event] = callback; },
    setAttribute() {}, focus() {},
    click() { throw Error('Downloads must start only when the visitor selects a button.'); },
  });
  const ids = ['download', 'status', 'form-hint', 'catalogue-downloads', 'lead-fields', 'office-seatings', 'furniture-catalogue', 'logo', 'name-error', 'phone-error', 'email-error'];
  const elements = Object.fromEntries(ids.map(id => [id, element()]));
  elements['catalogue-downloads'].hidden = true;
  const form = element();
  form.elements = Object.fromEntries(['name', 'phone', 'email'].map(key => [key, element()]));
  const buttonText = element();
  elements.download.querySelector = () => buttonText;
  const values = { name: 'Asha Kumar', phone: '9876543210', email: 'asha@example.com' };
  let submissions = 0;
  const context = vm.createContext({
    validateLead, URL, AbortSignal,
    crypto: { randomUUID: () => '00000000-0000-0000-0000-000000000000' },
    FormData: class { [Symbol.iterator]() { return Object.entries(values)[Symbol.iterator](); } },
    document: { querySelector: selector => selector === 'form' ? form : elements[selector.slice(1)], getElementById: id => elements[id] },
    window: { addEventListener() {} },
    fetch: async path => {
      if (path === '/api/config') return Response.json({ companyName: 'Paradise', logoUrl: '/logo' });
      submissions++;
      return submitResponse();
    },
  });
  vm.runInContext(source, context);
  return { elements, values, form, submissions: () => submissions, submit: () => form.listeners.submit({ preventDefault() {} }) };
}

test('buttons remain hidden during save and appear together after confirmation without automatic downloading', async () => {
  let finish;
  const saving = new Promise(resolve => finish = resolve);
  const page = screen(() => saving);
  assert.equal(page.elements['catalogue-downloads'].hidden, true);
  const submitted = page.submit();
  assert.equal(page.elements['catalogue-downloads'].hidden, true);
  assert.equal(page.elements.download.disabled, true);
  finish(Response.json({ success: true, catalogues }));
  await submitted;
  assert.equal(page.elements['catalogue-downloads'].hidden, false);
  assert.equal(page.elements['lead-fields'].hidden, true);
  for (const catalogue of catalogues) assert.equal(page.elements[catalogue.id].href, catalogue.url);
  await page.submit();
  assert.equal(page.submissions(), 1, 'selecting another catalogue must not resubmit the lead');
});

test('failed submissions keep download buttons hidden and permit retry', async () => {
  let attempts = 0;
  const page = screen(() => ++attempts === 1 ? Response.json({ error: 'Save failed.' }, { status: 503 }) : Response.json({ success: true, catalogues }));
  await page.submit();
  assert.equal(page.elements['catalogue-downloads'].hidden, true);
  assert.equal(page.elements['lead-fields'].hidden, false);
  assert.equal(page.elements.status.textContent, 'Save failed.');
  assert.equal(page.elements.download.disabled, false);
  await page.submit();
  assert.equal(page.elements['catalogue-downloads'].hidden, false);
});
