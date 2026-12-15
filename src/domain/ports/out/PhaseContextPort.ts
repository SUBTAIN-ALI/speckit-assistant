import { WorkflowPhase } from '../../models/types';

export interface PhaseContext {
  constitution: string | null;
  // Input files the phase needs, keyed by filename (e.g. 'spec.md' → content).
  inputFiles: Map<string, string>;
  // The phase template content (null when no template is defined).
  template: string | null;
  // Workspace-relative path for the feature's spec directory.
  featurePath: string | null;
}

export interface PhaseContextPort {
  resolve(
    workspacePath: string,
    phase: WorkflowPhase,
    featureName: string | null,
  ): Promise<PhaseContext>;
}
