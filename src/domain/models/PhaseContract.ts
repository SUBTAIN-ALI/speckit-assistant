import { WorkflowPhase } from './types';

export interface PhaseContract {
  phase: WorkflowPhase;
  // Files that must exist before the phase can run (relative to specs/{feature}/).
  requiredInputs: string[];
  // Files the phase is expected to produce (relative to specs/{feature}/).
  // An empty array means the phase has no canonical deliverable to validate
  // (e.g. clarification outputs to console, implementation writes source code).
  expectedOutputs: string[];
  // Template filename in scaffold/specify/templates/ (null = no template).
  templateFile: string | null;
  // True when the phase is interactive (Q&A with the user via terminal).
  interactive: boolean;
}

export const PHASE_CONTRACTS: Record<WorkflowPhase, PhaseContract> = {
  constitution: {
    phase: 'constitution',
    requiredInputs: [],
    expectedOutputs: [],
    templateFile: 'constitution-template.md',
    interactive: false,
  },
  specification: {
    phase: 'specification',
    requiredInputs: [],
    expectedOutputs: ['spec.md'],
    templateFile: 'spec-template.md',
    interactive: false,
  },
  clarification: {
    phase: 'clarification',
    requiredInputs: ['spec.md'],
    expectedOutputs: [],
    templateFile: null,
    interactive: true,
  },
  planning: {
    phase: 'planning',
    requiredInputs: ['spec.md'],
    expectedOutputs: ['plan.md'],
    templateFile: 'plan-template.md',
    interactive: false,
  },
  checklist: {
    phase: 'checklist',
    requiredInputs: ['spec.md'],
    expectedOutputs: [],
    templateFile: 'checklist-template.md',
    interactive: false,
  },
  analyze: {
    phase: 'analyze',
    requiredInputs: [],
    expectedOutputs: [],
    templateFile: null,
    interactive: false,
  },
  tasks: {
    phase: 'tasks',
    requiredInputs: ['spec.md', 'plan.md'],
    expectedOutputs: ['tasks.md'],
    templateFile: 'tasks-template.md',
    interactive: false,
  },
  taskstoissues: {
    phase: 'taskstoissues',
    requiredInputs: ['tasks.md'],
    expectedOutputs: [],
    templateFile: null,
    interactive: false,
  },
  implementation: {
    phase: 'implementation',
    requiredInputs: [],
    expectedOutputs: [],
    templateFile: null,
    interactive: false,
  },
};

// Labels shown in the UI and in attention messages.
export const PHASE_LABELS: Record<WorkflowPhase, string> = {
  constitution: 'Constitution',
  specification: 'Specification',
  clarification: 'Clarification',
  planning: 'Planning',
  checklist: 'Checklist',
  tasks: 'Tasks',
  analyze: 'Analysis',
  taskstoissues: 'Tasks to Issues',
  implementation: 'Implementation',
};
