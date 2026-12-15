import { PhasePromptPort } from '../../../domain/ports/out/PhasePromptPort';
import { WorkflowPhase, AgentConfig } from '../../../domain/models/types';
import { speckitInvocation } from '../agent/ProcessAgentRunner';

const PHASE_COMMANDS: Record<WorkflowPhase, string> = {
  constitution: '/speckit.constitution',
  specification: '/speckit.specify',
  clarification: '/speckit.clarify',
  planning: '/speckit.plan',
  checklist: '/speckit.checklist',
  analyze: '/speckit.analyze',
  tasks: '/speckit.tasks',
  taskstoissues: '/speckit.taskstoissues',
  implementation: '/speckit.implement',
};

export class SlashCommandPromptStrategy implements PhasePromptPort {
  async generatePrompt(
    workspacePath: string,
    phase: WorkflowPhase,
    featureName: string | null,
    _agentConfig: AgentConfig,
    context?: string,
  ): Promise<string> {
    const specArg = phase !== 'constitution' && featureName ? `specs/${featureName}` : null;
    const slashCmd = `${speckitInvocation(workspacePath, PHASE_COMMANDS[phase])}${specArg ? ` ${specArg}` : ''}`;
    return context?.trim() ? `${context.trim()}\n\n${slashCmd}` : slashCmd;
  }
}
