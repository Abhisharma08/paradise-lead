import { validateLead } from './validation.js';

const form = document.querySelector('form');
const button = document.querySelector('#download');
const buttonText = button.querySelector('span');
const status = document.querySelector('#status');
const hint = document.querySelector('#form-hint');
const again = document.querySelector('#download-again');
const fields = ['name', 'phone', 'email'];
const touched = new Set();
let busy = false;
let downloadUrl;
let requestId = crypto.randomUUID();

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
  if (busy) return;
  fields.forEach(key => touched.add(key));
  const { lead, valid } = update();
  if (!valid) { form.querySelector('[aria-invalid="true"]').focus(); return; }
  busy = true;
  fields.forEach(key => form.elements[key].readOnly = true);
  buttonText.textContent = 'Preparing your catalogue…';
  status.textContent = '';
  again.hidden = true;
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
    const type = response.headers.get('content-type') || '';
    let nextUrl;
    if (type.includes('application/pdf')) {
      nextUrl = URL.createObjectURL(await response.blob());
    } else if (type.includes('application/json')) {
      const result = await response.json();
      if (result.success !== true || result.downloadUrl !== '/catalogue.pdf') throw new Error('The catalogue could not be downloaded. Please try again.');
      nextUrl = result.downloadUrl;
    } else {
      throw new Error('The catalogue could not be downloaded. Please try again.');
    }
    if (downloadUrl?.startsWith('blob:')) URL.revokeObjectURL(downloadUrl);
    downloadUrl = nextUrl;
    again.href = downloadUrl;
    again.download = 'catalogue.pdf';
    again.click();
    again.hidden = false;
    status.dataset.error = 'false';
    status.textContent = 'Thank you. Your details have been saved and your download is ready.';
    requestId = crypto.randomUUID();
  } catch (error) {
    status.dataset.error = 'true';
    status.textContent = error.name === 'TimeoutError' ? 'This is taking longer than expected. Please try again.' : error.message;
  } finally {
    busy = false;
    fields.forEach(key => form.elements[key].readOnly = false);
    buttonText.textContent = 'Download Catalogue';
    update();
  }
});
update();
