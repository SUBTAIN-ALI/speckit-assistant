import { PhasePromptPort } from '../../../domain/ports/out/PhasePromptPort';
import { PhaseContextPort } from '../../../domain/ports/out/PhaseContextPort';
import { WorkflowPhase, AgentConfig } from '../../../domain/models/types';
import { PHASE_LABELS } from '../../../domain/models/PhaseContract';

export class NaturalLanguagePromptStrategy implements PhasePromptPort {
  constructor(private contextResolver: PhaseContextPort) {}

  async generatePrompt(
    workspacePath: string,
    phase: WorkflowPhase,
    featureName: string | null,
    _agentConfig: AgentConfig,
    context?: string,
  ): Promise<string> {
    const ctx = await this.contextResolver.resolve(workspacePath, phase, featureName);
    const featureDir = ctx.featurePath ?? '.specify/memory';

    const sections: string[] = [];

    // Phase-specific instruction
    sections.push(this.phaseInstruction(phase, featureName, featureDir));

    // Constitution context
    if (ctx.constitution) {
      sections.push(`## Project Constitution\nFollow these principles:\n\n${ctx.constitution}`);
    }

    // Input files as context
    if (ctx.inputFiles.size > 0) {
      sections.push('## Input Files\nUse the following files as context for your work:');
      for (const [name, content] of ctx.inputFiles) {
        sections.push(`### ${name}\n\`\`\`markdown\n${content}\n\`\`\``);
      }
    }

    // Template showing expected output format
    if (ctx.template) {
      sections.push(
        `## Output Format\nFollow this template structure for your output. `
        + `Replace all placeholder text with actual content based on the input files above:\n\n${ctx.template}`
      );
    }

    // User refinement / extra context
    if (context?.trim()) {
      sections.push(`## Additional Instructions\n${context.trim()}`);
    }

    return sections.join('\n\n');
  }

  private phaseInstruction(phase: WorkflowPhase, featureName: string | null, featureDir: string): string {
    const label = PHASE_LABELS[phase];
    const feature = featureName ? `"${featureName}"` : 'the project';

    switch (phase) {
      case 'constitution':
        return [
          `# Task: Create Project Constitution`,
          `You are creating a project constitution that defines the core principles, constraints, and governance rules for this project.`,
          `Read the existing codebase to understand the project's technology stack, patterns, and conventions.`,
          `Write the constitution to: .specify/memory/constitution.md`,
        ].join('\n');

      case 'specification':
        return [
          `# Task: Create ${label} for ${feature}`,
          `You are writing a feature specification based on the requirements provided.`,
          `The specification must include: user stories (prioritized, independently testable), functional requirements, success criteria, and assumptions.`,
          `Read any requirements from: ${featureDir}/requirements.md`,
          `Write the specification to: ${featureDir}/spec.md`,
        ].join('\n');

      case 'clarification':
        return [
          `# Task: ${label} for ${feature}`,
          `You are conducting a clarification session for this feature.`,
          `Read the specification at: ${featureDir}/spec.md`,
          `Ask the user questions about anything unclear, ambiguous, or missing from the spec.`,
          `When all questions are answered, write a summary to: ${featureDir}/clarification.md`,
          `End with a "Completion Report" section summarizing what was clarified.`,
        ].join('\n');

      case 'planning':
        return [
          `# Task: Create Implementation Plan for ${feature}`,
          `You are creating a detailed implementation plan based on the feature specification.`,
          `Read the specification at: ${featureDir}/spec.md`,
          `Research the existing codebase to understand the technical context, project structure, dependencies, and conventions.`,
          `The plan must include: summary, technical context, constitution check, project structure, and complexity tracking.`,
          `Write the main plan to: ${featureDir}/plan.md`,
          `Also produce these supporting documents:`,
          `- ${featureDir}/research.md — technical research findings from the codebase`,
          `- ${featureDir}/data-model.md — data model design (if applicable)`,
          `- ${featureDir}/quickstart.md — step-by-step guide to run/test the feature`,
          `- ${featureDir}/contracts/ — API contracts or interface definitions (if applicable)`,
        ].join('\n');

      case 'checklist':
        return [
          `# Task: Create ${label} for ${feature}`,
          `You are creating quality checklists based on the feature specification and plan.`,
          `Read the specification at: ${featureDir}/spec.md`,
          `Read the plan at: ${featureDir}/plan.md (if it exists)`,
          `Create checklists that verify requirements quality — each item is a criterion to review, not an implementation task.`,
          `Write checklist files to: ${featureDir}/checklists/ directory (one .md file per checklist category)`,
          `Or a single file to: ${featureDir}/checklist.md`,
        ].join('\n');

      case 'analyze':
        return [
          `# Task: Analyze ${feature}`,
          `You are analyzing the feature's specification and related artifacts.`,
          `Read all available files in: ${featureDir}/`,
          `Provide a thorough analysis of the feature's design, potential issues, risks, and recommendations.`,
          `Output your analysis to the console (it will be captured automatically).`,
        ].join('\n');

      case 'tasks':
        return [
          `# Task: Create Task List for ${feature}`,
          `You are breaking down the implementation plan into actionable tasks.`,
          `Read the specification at: ${featureDir}/spec.md`,
          `Read the plan at: ${featureDir}/plan.md`,
          `Tasks must be organized by user story so each can be implemented and tested independently.`,
          `Include exact file paths, mark parallelizable tasks with [P], and tag each task with its user story.`,
          `Write the task list to: ${featureDir}/tasks.md`,
        ].join('\n');

      case 'taskstoissues':
        return [
          `# Task: Convert Tasks to Issues for ${feature}`,
          `You are converting the task list into trackable issues.`,
          `Read the tasks at: ${featureDir}/tasks.md`,
          `Create issues in the project's issue tracker based on the tasks.`,
        ].join('\n');

      case 'implementation':
        return [
          `# Task: Implement ${feature}`,
          `You are implementing the feature based on its specification, plan, and task list.`,
          `Read all specification artifacts in: ${featureDir}/`,
          `Follow the tasks in: ${featureDir}/tasks.md (if it exists)`,
          `Implement the code changes, checking off tasks as you complete them.`,
          `Follow the project's coding conventions and the constitution's principles.`,
        ].join('\n');
    }
  }
}
