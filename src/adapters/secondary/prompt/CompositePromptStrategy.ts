import * as fs from 'fs';
import * as path from 'path';
import { PhasePromptPort } from '../../../domain/ports/out/PhasePromptPort';
import { WorkflowPhase, AgentConfig } from '../../../domain/models/types';
import { NaturalLanguagePromptStrategy } from './NaturalLanguagePromptStrategy';
import { SlashCommandPromptStrategy } from './SlashCommandPromptStrategy';
import { PhaseContextPort } from '../../../domain/ports/out/PhaseContextPort';

// Selects the right prompt strategy at runtime based on the workspace's
// integration config and the agent type. Agents with SpecKit extensions
// installed (codex with invoke_separator) get slash commands; everything
// else gets natural language prompts that any agent can follow.
export class CompositePromptStrategy implements PhasePromptPort {
  private nlStrategy: NaturalLanguagePromptStrategy;
  private slashStrategy: SlashCommandPromptStrategy;

  constructor(contextResolver: PhaseContextPort) {
    this.nlStrategy = new NaturalLanguagePromptStrategy(contextResolver);
    this.slashStrategy = new SlashCommandPromptStrategy();
  }

  async generatePrompt(
    workspacePath: string,
    phase: WorkflowPhase,
    featureName: string | null,
    agentConfig: AgentConfig,
    context?: string,
  ): Promise<string> {
    if (this.hasSlashCommandSupport(workspacePath, agentConfig)) {
      return this.slashStrategy.generatePrompt(workspacePath, phase, featureName, agentConfig, context);
    }
    return this.nlStrategy.generatePrompt(workspacePath, phase, featureName, agentConfig, context);
  }

  private hasSlashCommandSupport(workspacePath: string, agentConfig: AgentConfig): boolean {
    // Only codex (openai) is known to support SpecKit slash commands natively.
    // Even then, only when the workspace has an integration config with an
    // invoke_separator (meaning the SpecKit extension was installed for it).
    if (agentConfig.agentType !== 'openai') return false;
    try {
      const cfgPath = path.join(workspacePath, '.specify', 'integration.json');
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      const active = cfg?.integration ?? cfg?.default_integration;
      return active === 'codex' && !!cfg?.integration_settings?.codex?.invoke_separator;
    } catch {
      return false;
    }
  }
}
