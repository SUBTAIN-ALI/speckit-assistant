import * as fs from 'fs';
import * as path from 'path';
import { NextResponse } from 'next/server';
import { agentRepository, extensionRepository, specifyCli } from '../../../../adapters/di';
import { bundledExtensionDir, getAppRoot, getWorkspacePath } from '../../../../adapters/primary/api/utils';
import { describeWorkspace } from '../../../../adapters/secondary/fs/workspaceConfig';
import { activeAgent } from '../../../../domain/models/agents';
import { BUNDLED_EXTENSIONS } from '../../../../domain/models/extensions';
import { INTEGRATION_FOR_AGENT, buildInitArgs, buildSpecifyArgs } from '../../../../domain/services/specifyArgs';
import { nativeSpecKitInit } from '../../../../domain/services/workspaceInitializer';
import { ensureBundledExtensionsInstalled } from '../../../../domain/services/extensionInstaller';

function isSpecKitFullyInitialized(ws: string): boolean {
  const specifyDir = path.join(ws, '.specify');
  return fs.existsSync(path.join(specifyDir, 'templates')) || fs.existsSync(path.join(specifyDir, 'scripts'));
}

// "Set up Spec Kit" for the open project: `specify init` with the active agent's
// integration, then bundled extensions. Uses native Node.js initializer when
// the Python `specify` CLI is not available.
//   POST → { success, integration, steps: [{ step, ok, output }] }
export async function POST() {
  try {
    const ws = getWorkspacePath();
    const appRoot = getAppRoot();
    const steps: Array<{ step: string; ok: boolean; output: string }> = [];
    const agent = activeAgent(await agentRepository.getAgents(ws));
    const integration = INTEGRATION_FOR_AGENT[agent?.agentType ?? 'claude'];
    const cliAvailable = await specifyCli.isAvailable(ws);

    if (!isSpecKitFullyInitialized(ws)) {
      if (cliAvailable) {
        // Use Python CLI when available (full-featured)
        const init = await specifyCli.run(ws, buildInitArgs(integration));
        steps.push({ step: `specify init (${integration})`, ok: init.code === 0, output: init.output });
        if (init.code !== 0 || !isSpecKitFullyInitialized(ws)) {
          return NextResponse.json({ success: false, integration, steps, error: 'Spec Kit setup failed. See the output below.' }, { status: 500 });
        }
      } else {
        // Native fallback: scaffold without Python
        const result = nativeSpecKitInit(ws, appRoot, integration);
        steps.push({
          step: `native init (${integration})`,
          ok: result.success,
          output: result.success
            ? 'Spec Kit initialized (native mode — no Python CLI needed).'
            : `Native init failed: ${result.error}`,
        });
        if (!result.success) {
          return NextResponse.json({ success: false, integration, steps, error: result.error }, { status: 500 });
        }
      }
    }

    // Install all bundled extensions natively (no Python needed)
    const extResult = ensureBundledExtensionsInstalled(ws, appRoot);
    if (extResult.installed.length > 0) {
      steps.push({
        step: 'install bundled extensions',
        ok: true,
        output: `Installed: ${extResult.installed.join(', ')}`,
      });
    }
    if (extResult.errors.length > 0) {
      steps.push({
        step: 'install bundled extensions (errors)',
        ok: false,
        output: extResult.errors.join('\n'),
      });
    }

    const success = steps.every(s => s.ok);
    return NextResponse.json(
      { success, integration, steps, ...(success ? {} : { error: 'Some steps failed. See the output below.' }) },
      { status: success ? 200 : 500 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
