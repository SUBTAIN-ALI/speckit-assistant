import { NextResponse } from 'next/server';
import { extensionRepository, specifyCli } from '../../../adapters/di';
import { getWorkspacePath, getAppRoot, bundledExtensionDir } from '../../../adapters/primary/api/utils';
import { BUNDLED_EXTENSIONS } from '../../../domain/models/extensions';
import { buildSpecifyArgs, SpecifyActionInput } from '../../../domain/services/specifyArgs';
import { installBundledExtension, ensureBundledExtensionsInstalled } from '../../../domain/services/extensionInstaller';
import { nativeSpecKitInit } from '../../../domain/services/workspaceInitializer';
import * as fs from 'fs';
import * as path from 'path';

export async function GET() {
  try {
    const workspacePath = getWorkspacePath();
    const appRoot = getAppRoot();

    // Auto-install bundled extensions on first load (native, no Python needed)
    ensureBundledExtensionsInstalled(workspacePath, appRoot);

    // Auto-initialize workspace if templates are missing (e.g. extensions
    // auto-install created .specify/ but templates weren't scaffolded yet)
    const specifyDir = path.join(workspacePath, '.specify');
    if (fs.existsSync(specifyDir) &&
        !fs.existsSync(path.join(specifyDir, 'templates')) &&
        !fs.existsSync(path.join(specifyDir, 'scripts'))) {
      nativeSpecKitInit(workspacePath, appRoot, 'codex');
    }

    const [available, installed] = await Promise.all([
      specifyCli.isAvailable(workspacePath),
      extensionRepository.listInstalled(workspacePath),
    ]);
    return NextResponse.json({ available, installed, bundled: BUNDLED_EXTENSIONS });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body || {};
    if (!action) return NextResponse.json({ error: 'Missing action' }, { status: 400 });

    // Install the `specify` CLI itself (separate from `specify extension ...`).
    if (action === 'install-cli') {
      const wsPath = getWorkspacePath();
      const { code, output } = await specifyCli.installCli(wsPath);
      const available = await specifyCli.isAvailable(wsPath);
      return NextResponse.json({ success: code === 0, code, output, available });
    }

    const workspacePath = getWorkspacePath();

    // Bundled extension install: use native Node.js installer (no Python needed)
    if (action === 'install-bundled') {
      const bundled = BUNDLED_EXTENSIONS.find(b => b.id === body.id);
      if (!bundled) return NextResponse.json({ error: `Unknown bundled extension: ${body.id}` }, { status: 400 });
      const dir = bundledExtensionDir(bundled.dir);
      const result = installBundledExtension(workspacePath, dir, bundled.id, body.priority ?? 10);
      if (!result.success) {
        return NextResponse.json({ success: false, code: 1, output: result.error || 'Install failed' });
      }
      const installed = await extensionRepository.listInstalled(workspacePath);
      return NextResponse.json({
        success: true,
        code: 0,
        output: `Extension "${bundled.label}" installed successfully.`,
        installed,
      });
    }

    // Native enable/disable: toggle the enabled flag in .registry
    if (action === 'enable' || action === 'disable') {
      const registryPath = path.join(workspacePath, '.specify', 'extensions', '.registry');
      if (!fs.existsSync(registryPath)) {
        return NextResponse.json({ error: 'No extensions registry found' }, { status: 400 });
      }
      const registry = JSON.parse(fs.readFileSync(registryPath, 'utf-8'));
      const id = body.id;
      if (!registry.extensions?.[id]) {
        return NextResponse.json({ error: `Extension "${id}" not found` }, { status: 404 });
      }
      registry.extensions[id].enabled = action === 'enable';
      fs.writeFileSync(registryPath, JSON.stringify(registry, null, 2));
      const installed = await extensionRepository.listInstalled(workspacePath);
      return NextResponse.json({
        success: true,
        code: 0,
        output: `Extension "${id}" ${action === 'enable' ? 'enabled' : 'disabled'}.`,
        installed,
      });
    }

    // Native remove: delete registry entry and extension folder
    if (action === 'remove') {
      const registryPath = path.join(workspacePath, '.specify', 'extensions', '.registry');
      if (!fs.existsSync(registryPath)) {
        return NextResponse.json({ error: 'No extensions registry found' }, { status: 400 });
      }
      const registry = JSON.parse(fs.readFileSync(registryPath, 'utf-8'));
      const id = body.id;
      if (!registry.extensions?.[id]) {
        return NextResponse.json({ error: `Extension "${id}" not found` }, { status: 404 });
      }
      delete registry.extensions[id];
      fs.writeFileSync(registryPath, JSON.stringify(registry, null, 2));
      const extFolder = path.join(workspacePath, '.specify', 'extensions', id);
      if (fs.existsSync(extFolder)) {
        fs.rmSync(extFolder, { recursive: true, force: true });
      }
      const installed = await extensionRepository.listInstalled(workspacePath);
      return NextResponse.json({
        success: true,
        code: 0,
        output: `Extension "${id}" removed.`,
        installed,
      });
    }

    // Community/catalog installs still use the specify CLI
    let input: SpecifyActionInput;
    input = { ...body } as SpecifyActionInput;

    let args: string[];
    try {
      args = buildSpecifyArgs(input);
    } catch (e: any) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }

    const { code, output } = await specifyCli.run(workspacePath, args);
    const installed = await extensionRepository.listInstalled(workspacePath);
    return NextResponse.json({ success: code === 0, code, output, installed });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
