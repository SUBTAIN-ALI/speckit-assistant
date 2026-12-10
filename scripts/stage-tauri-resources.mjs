import { cpSync, rmSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const dest = resolve(root, 'src-tauri', 'resources');

// Clean previous staging
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });

const copies = [
  ['.next/standalone', 'app'],
  ['.next/static', 'app/.next/static'],
  ['public', 'app/public'],
  ['dist/server', 'app/dist/server'],
  ['packages/protocol/dist', 'app/packages/protocol/dist'],
  ['packages/agent/dist', 'app/packages/agent/dist'],
];

for (const [src, target] of copies) {
  const srcPath = resolve(root, src);
  const destPath = resolve(dest, target);
  try {
    cpSync(srcPath, destPath, { recursive: true });
    console.log(`  ✓ ${src} → resources/${target}`);
  } catch (e) {
    console.warn(`  ⚠ Skipped ${src}: ${e.message}`);
  }
}

console.log('Resources staged for Tauri bundle.');
