import * as fs from 'fs';
import * as path from 'path';
import { BundledExtension, BUNDLED_EXTENSIONS } from '../models/extensions';

const REGISTRY_FILE = '.registry';

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readRegistry(extDir: string): any {
  const p = path.join(extDir, REGISTRY_FILE);
  if (!fs.existsSync(p)) return { schema_version: '1.0', extensions: {} };
  try {
    return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch {
    return { schema_version: '1.0', extensions: {} };
  }
}

function writeRegistry(extDir: string, registry: any): void {
  fs.writeFileSync(path.join(extDir, REGISTRY_FILE), JSON.stringify(registry, null, 2) + '\n');
}

function copyDirRecursive(src: string, dest: string): void {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function installBundledExtension(
  workspacePath: string,
  bundledDir: string,
  extensionId: string,
  priority?: number,
): { success: boolean; error?: string } {
  try {
    if (!fs.existsSync(bundledDir)) {
      return { success: false, error: `Extension directory not found: ${bundledDir}` };
    }
    const manifestPath = path.join(bundledDir, 'extension.yml');
    if (!fs.existsSync(manifestPath)) {
      return { success: false, error: `No extension.yml found in ${bundledDir}` };
    }

    const extDir = path.join(workspacePath, '.specify', 'extensions');
    ensureDir(extDir);

    const destDir = path.join(extDir, extensionId);
    copyDirRecursive(bundledDir, destDir);

    const registry = readRegistry(extDir);
    if (!registry.extensions) registry.extensions = {};
    registry.extensions[extensionId] = {
      source: 'local',
      enabled: true,
      ...(typeof priority === 'number' ? { priority } : { priority: 10 }),
    };
    writeRegistry(extDir, registry);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export function ensureBundledExtensionsInstalled(
  workspacePath: string,
  appRoot: string,
): { installed: string[]; skipped: string[]; errors: string[] } {
  const extDir = path.join(workspacePath, '.specify', 'extensions');
  const registry = readRegistry(extDir);
  const existingIds = new Set(Object.keys(registry.extensions || {}));

  const installed: string[] = [];
  const skipped: string[] = [];
  const errors: string[] = [];

  for (const ext of BUNDLED_EXTENSIONS) {
    if (existingIds.has(ext.id)) {
      skipped.push(ext.id);
      continue;
    }
    const bundledDir = path.join(appRoot, 'extensions', ext.dir);
    const result = installBundledExtension(workspacePath, bundledDir, ext.id, 10);
    if (result.success) {
      installed.push(ext.id);
    } else {
      errors.push(`${ext.id}: ${result.error}`);
    }
  }

  return { installed, skipped, errors };
}
