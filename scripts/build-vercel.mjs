import { copyFile, mkdir, open, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'dist');
const catalogue = resolve(root, process.env.CATALOGUE_PATH || 'assets/catalogue.pdf');
const pdf = await open(catalogue, 'r');
try {
  const signature = Buffer.alloc(5);
  await pdf.read(signature, 0, 5, 0);
  if (signature.toString() !== '%PDF-') throw new Error('The catalogue must be a PDF.');
} finally { await pdf.close(); }

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'style.css', 'app.js', 'validation.js']) {
  await copyFile(resolve(root, 'public', file), resolve(output, file));
}
await copyFile(catalogue, resolve(output, 'catalogue.pdf'));
console.log('Built static page and catalogue for Vercel. API handlers are in api/.');
