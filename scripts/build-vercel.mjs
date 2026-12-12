import { copyFile, mkdir, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'dist');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'style.css', 'app.js', 'validation.js']) {
  await copyFile(resolve(root, 'public', file), resolve(output, file));
}
await mkdir(resolve(output, 'catalogues'), { recursive: true });
await copyFile(resolve(root, 'public', 'Paradise - Office Seatings.pdf'), resolve(output, 'catalogues', 'office-seatings.pdf'));
await copyFile(resolve(root, 'public', 'Paradise - Modular Furniture.pdf'), resolve(output, 'catalogues', 'furniture-catalogue.pdf'));
console.log('Built page and two direct-download catalogues for Vercel.');
