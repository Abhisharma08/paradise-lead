import { validateLead } from './validation.js';

const form = document.querySelector('form');
const button = document.querySelector('#download');
const buttonText = button.querySelector('span');
const status = document.querySelector('#status');
const hint = document.querySelector('#form-hint');
const downloads = document.querySelector('#catalogue-downloads');
const leadFields = document.querySelector('#lead-fields');
const fields = ['name', 'phone', 'email'];
const touched = new Set();
let busy = false;
let submitted = false;
const requestId = crypto.randomUUID();

fetch('/api/config').then(response => response.json()).then(config => {
  document.title = `${config.companyName} | Download Catalogue`;
  const logo = document.querySelector('#logo');
  logo.src = config.logoUrl;
  logo.alt = `${config.companyName} logo`;
}).catch(() => {});

function update() {
  const result = validateLead(Object.fromEntries(new FormData(form)));
  for (const key of fields) {
    const error = touched.has(key) ? result.errors[key] || '' : '';
    document.querySelector(`#${key}-error`).textContent = error;
    form.elements[key].setAttribute('aria-invalid', String(Boolean(error)));
  }
  button.hidden = !result.valid && !busy;
  button.disabled = busy;
  hint.hidden = result.valid || busy;
  return result;
}
for (const key of fields) {
  form.elements[key].addEventListener('blur', () => { touched.add(key); update(); });
  form.elements[key].addEventListener('input', () => {
    if (!busy) { status.textContent = ''; status.dataset.error = 'false'; }
    update();
  });
  form.elements[key].addEventListener('change', update);
}
window.addEventListener('pageshow', update);

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || submitted) return;
  fields.forEach(key => touched.add(key));
  const { lead, valid } = update();
  if (!valid) { form.querySelector('[aria-invalid="true"]').focus(); return; }
  busy = true;
  fields.forEach(key => form.elements[key].readOnly = true);
  buttonText.textContent = 'Saving your details…';
  status.textContent = '';
  downloads.hidden = true;
  update();
  try {
    const response = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...lead, requestId }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || 'We could not save your details. Please try again.');
    }
    const result = await response.json();
    const ids = ['office-seatings', 'furniture-catalogue'];
    if (result.success !== true || !Array.isArray(result.catalogues) || result.catalogues.length !== ids.length) throw new Error('Your catalogue links could not be loaded. Please try again.');
    const links = ids.map(id => {
      const catalogue = result.catalogues.find(item => item.id === id);
      const url = new URL(catalogue?.url || '');
      if (url.protocol !== 'https:' || url.hostname !== 'workdrive.zohoexternal.in' || !url.pathname.startsWith('/file/')) throw new Error('Your catalogue links could not be loaded. Please try again.');
      return { id, url: url.href };
    });
    for (const { id, url } of links) {
      document.getElementById(id).href = url;
    }
    submitted = true;
    leadFields.hidden = true;
    downloads.hidden = false;
    status.dataset.error = 'false';
    status.textContent = 'Thank you. Your details have been saved. Choose a catalogue to download.';
  } catch (error) {
    status.dataset.error = 'true';
    status.textContent = error.name === 'TimeoutError' ? 'This is taking longer than expected. Please try again.' : error.message;
  } finally {
    busy = false;
    fields.forEach(key => form.elements[key].readOnly = submitted);
    buttonText.textContent = 'Get Catalogues';
    update();
  }
});
update();
