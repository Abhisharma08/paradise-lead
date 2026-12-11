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
console.log('Built static page for Vercel. Catalogue links are returned after a successful submission.');
