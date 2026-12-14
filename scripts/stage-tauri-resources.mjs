import { cpSync, copyFileSync, rmSync, mkdirSync } from 'fs';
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
  ['packages/protocol/dist', 'app/packages/protocol/dist'],
  ['packages/agent/dist', 'app/packages/agent/dist'],
];

for (const [src, target] of copies) {
  const srcPath = resolve(root, src);
  const destPath = resolve(dest, target);
  try {
    cpSync(srcPath, destPath, { recursive: true, dereference: true });
    console.log(`  ✓ ${src} → resources/${target}`);
  } catch (e) {
    console.warn(`  ⚠ Skipped ${src}: ${e.message}`);
  }
}

// Copy the Tauri server wrapper into the app root (next to server.js).
// Tauri's Rust code launches this wrapper instead of server.js directly.
const wrapperSrc = resolve(__dirname, 'tauri-server-wrapper.js');
const wrapperDest = resolve(dest, 'app', 'tauri-server-wrapper.js');
try {
  copyFileSync(wrapperSrc, wrapperDest);
  console.log('  ✓ tauri-server-wrapper.js → resources/app/tauri-server-wrapper.js');
} catch (e) {
  console.warn(`  ⚠ Skipped tauri-server-wrapper.js: ${e.message}`);
}

console.log('Resources staged for Tauri bundle.');
