import { WorkflowPhase, AgentConfig } from '../../models/types';

export interface PhasePromptPort {
  generatePrompt(
    workspacePath: string,
    phase: WorkflowPhase,
    featureName: string | null,
    agentConfig: AgentConfig,
    context?: string,
  ): Promise<string>;
}
