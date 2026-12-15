import * as fs from 'fs';
import * as path from 'path';

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function copyDirRecursive(src: string, dest: string): void {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function nativeSpecKitInit(
  workspacePath: string,
  appRoot: string,
  integration: string,
): { success: boolean; error?: string } {
  try {
    const scaffoldDir = path.join(appRoot, 'scaffold', 'specify');
    if (!fs.existsSync(scaffoldDir)) {
      return { success: false, error: `Scaffold directory not found: ${scaffoldDir}` };
    }

    const specifyDir = path.join(workspacePath, '.specify');
    ensureDir(specifyDir);

    // Templates
    const tplSrc = path.join(scaffoldDir, 'templates');
    if (fs.existsSync(tplSrc)) {
      copyDirRecursive(tplSrc, path.join(specifyDir, 'templates'));
    }

    // Scripts
    const scriptsSrc = path.join(scaffoldDir, 'scripts');
    if (fs.existsSync(scriptsSrc)) {
      copyDirRecursive(scriptsSrc, path.join(specifyDir, 'scripts'));
      // Make scripts executable
      const bashDir = path.join(specifyDir, 'scripts', 'bash');
      if (fs.existsSync(bashDir)) {
        for (const f of fs.readdirSync(bashDir)) {
          if (f.endsWith('.sh')) {
            fs.chmodSync(path.join(bashDir, f), 0o755);
          }
        }
      }
    }

    // Memory (constitution)
    const memorySrc = path.join(scaffoldDir, 'memory');
    if (fs.existsSync(memorySrc)) {
      const memDest = path.join(specifyDir, 'memory');
      ensureDir(memDest);
      for (const f of fs.readdirSync(memorySrc)) {
        const destName = f === 'constitution-template.json' ? '.constitution-template.json' : f;
        fs.copyFileSync(path.join(memorySrc, f), path.join(memDest, destName));
      }
    }

    // Workflows
    const wfSrc = path.join(scaffoldDir, 'workflows');
    if (fs.existsSync(wfSrc)) {
      copyDirRecursive(wfSrc, path.join(specifyDir, 'workflows'));
    }

    // .gitignore (stored as gitignore.txt to avoid git ignoring it)
    const gitignoreSrc = path.join(scaffoldDir, 'gitignore.txt');
    if (fs.existsSync(gitignoreSrc)) {
      fs.copyFileSync(gitignoreSrc, path.join(specifyDir, '.gitignore'));
    }

    // Workflow registry
    const registryPath = path.join(specifyDir, 'workflows', 'workflow-registry.json');
    if (!fs.existsSync(registryPath)) {
      const registry = {
        schema_version: '1.0',
        workflows: {
          speckit: {
            name: 'Full SDD Cycle',
            version: '1.0.2',
            description: 'Runs specify → plan → tasks → implement with review gates',
            source: 'bundled',
            installed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        },
      };
      fs.writeFileSync(registryPath, JSON.stringify(registry, null, 2) + '\n');
    }

    // Runtime state
    const runtimeDir = path.join(specifyDir, '.runtime');
    ensureDir(runtimeDir);
    const statePath = path.join(runtimeDir, 'workflow-state.json');
    if (!fs.existsSync(statePath)) {
      const state = {
        expertiseProfile: { technicalLevel: 'technical', domainKnowledge: 'has-domain', mode: 'power-user' },
        constitutionPhase: { phase: 'constitution', status: 'idle' },
        features: [],
        activeFeatureName: null,
      };
      fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
    }

    // Init options
    const initOptionsPath = path.join(specifyDir, 'init-options.json');
    if (!fs.existsSync(initOptionsPath)) {
      const opts = {
        ai: integration,
        ai_skills: true,
        allow_symlinks: false,
        feature_numbering: 'sequential',
        here: true,
        integration,
        script: 'sh',
        speckit_version: '1.0.0',
      };
      fs.writeFileSync(initOptionsPath, JSON.stringify(opts, null, 2) + '\n');
    }

    // Integration config
    const integrationPath = path.join(specifyDir, 'integration.json');
    if (!fs.existsSync(integrationPath)) {
      const integrationConfig = {
        version: '1.0.0',
        integration_state_schema: 1,
        installed_integrations: [integration],
        integration_settings: {
          [integration]: { script: 'sh', invoke_separator: '-' },
        },
        integration,
        default_integration: integration,
      };
      fs.writeFileSync(integrationPath, JSON.stringify(integrationConfig, null, 2) + '\n');
    }

    // Extensions.yml
    const extensionsYmlPath = path.join(specifyDir, 'extensions.yml');
    if (!fs.existsSync(extensionsYmlPath)) {
      fs.writeFileSync(extensionsYmlPath, 'installed: []\nsettings:\n  auto_execute_hooks: true\nhooks: {}\n');
    }

    // Extensions registry
    const extDir = path.join(specifyDir, 'extensions');
    ensureDir(extDir);
    const extRegistryPath = path.join(extDir, '.registry');
    if (!fs.existsSync(extRegistryPath)) {
      fs.writeFileSync(extRegistryPath, JSON.stringify({ schema_version: '1.0', extensions: {} }, null, 2) + '\n');
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
