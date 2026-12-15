import * as fs from 'fs';
import * as path from 'path';
import { PhaseContextPort, PhaseContext } from '../../../domain/ports/out/PhaseContextPort';
import { WorkflowPhase } from '../../../domain/models/types';
import { PHASE_CONTRACTS } from '../../../domain/models/PhaseContract';

export class FSPhaseContextResolver implements PhaseContextPort {
  private scaffoldRoot: string;

  constructor(scaffoldRoot?: string) {
    // Default: templates live in the repo's scaffold/specify/templates/ folder.
    // In production the bundled app copies them next to the server entry point.
    this.scaffoldRoot = scaffoldRoot
      || this.findScaffoldRoot();
  }

  private findScaffoldRoot(): string {
    // Walk up from this file to find the scaffold directory.
    // In dev: <repo>/src/adapters/secondary/prompt/ → <repo>/scaffold/specify/templates/
    // In prod: <app>/scaffold/specify/templates/ (bundled alongside server.js)
    const candidates = [
      path.resolve(__dirname, '../../../../scaffold/specify/templates'),
      path.resolve(__dirname, '../../../scaffold/specify/templates'),
      path.resolve(__dirname, '../../scaffold/specify/templates'),
      path.resolve(__dirname, '../scaffold/specify/templates'),
      path.resolve(__dirname, 'scaffold/specify/templates'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return candidates[0];
  }

  async resolve(
    workspacePath: string,
    phase: WorkflowPhase,
    featureName: string | null,
  ): Promise<PhaseContext> {
    const contract = PHASE_CONTRACTS[phase];
    const featurePath = featureName ? `specs/${featureName}` : null;

    // Read constitution
    let constitution: string | null = null;
    const constitutionPath = path.join(workspacePath, '.specify', 'memory', 'constitution.md');
    if (fs.existsSync(constitutionPath)) {
      constitution = fs.readFileSync(constitutionPath, 'utf-8').trim() || null;
    }

    // Gather input files the phase depends on
    const inputFiles = new Map<string, string>();
    if (featurePath) {
      for (const inputFile of contract.requiredInputs) {
        const absPath = path.join(workspacePath, featurePath, inputFile);
        if (fs.existsSync(absPath)) {
          const content = fs.readFileSync(absPath, 'utf-8').trim();
          if (content) inputFiles.set(inputFile, content);
        }
      }

      // Also try to read requirements.md as extra context (always useful)
      const reqPath = path.join(workspacePath, featurePath, 'requirements.md');
      if (fs.existsSync(reqPath)) {
        const reqContent = fs.readFileSync(reqPath, 'utf-8').trim();
        if (reqContent) inputFiles.set('requirements.md', reqContent);
      }
    }

    // Read the template
    let template: string | null = null;
    if (contract.templateFile) {
      const templatePath = path.join(this.scaffoldRoot, contract.templateFile);
      if (fs.existsSync(templatePath)) {
        template = fs.readFileSync(templatePath, 'utf-8').trim() || null;
      }
    }

    return { constitution, inputFiles, template, featurePath };
  }
}
