import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(currentDir, '../dist');
const tempDir = path.join(distDir, 'preload-cjs');
const compiledPreload = path.join(tempDir, 'preload.js');
const targetPreload = path.join(distDir, 'preload.cjs');

if (!fs.existsSync(compiledPreload)) {
  console.error(`[desktop:build] Expected compiled preload at ${compiledPreload}`);
  process.exit(1);
}

fs.renameSync(compiledPreload, targetPreload);
fs.rmSync(tempDir, { recursive: true, force: true });
