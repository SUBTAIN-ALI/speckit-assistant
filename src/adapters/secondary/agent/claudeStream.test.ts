import { describe, it, expect } from 'vitest';
import { ClaudeStreamRenderer, renderClaudeEvent } from './claudeStream';

describe('claudeStream', () => {
  it('renders tool errors and error results, ignores noise', () => {
    expect(renderClaudeEvent({ type: 'user', message: { content: [{ type: 'tool_result', is_error: true, content: 'Permission denied\nmore' }] } })).toBe('  ✗ Permission denied\n');
    expect(renderClaudeEvent({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } })).toBe('');
    expect(renderClaudeEvent({ type: 'rate_limit_event' })).toBe('');
    expect(renderClaudeEvent({ type: 'result', subtype: 'error_max_turns', is_error: true })).toContain('✗ Finished with an error (error_max_turns)');
  });
  it('passes through non-JSON lines (CLI warnings) and flushes a trailing partial line', () => {
    const r = new ClaudeStreamRenderer();
    expect(r.push('Warning: something\r\n{"type":"assistant","message":{"content":[{"type":"text","text":"hi"}]}}')).toBe('Warning: something\n');
    expect(r.flush()).toBe('hi\n');
  });

  it('renders current-format agent_message text', () => {
    const ev = { type: 'item.completed', item: { type: 'agent_message', text: 'I fixed two issues.' } };
    expect(renderClaudeEvent(ev)).toBe('I fixed two issues.\n');
  });
  it('renders current-format tool_call on item.started', () => {
    const ev = { type: 'item.started', item: { type: 'tool_call', name: 'Bash', input: { command: 'npm test' } } };
    expect(renderClaudeEvent(ev)).toBe('→ Bash npm test\n');
  });
  it('renders current-format file_change with short paths', () => {
    const ev = { type: 'item.completed', item: { type: 'file_change', changes: [{ path: '/a/b/specs/feature/quickstart.md', kind: 'update' }] } };
    expect(renderClaudeEvent(ev)).toBe('  📄 update feature/quickstart.md\n');
  });
  it('renders current-format tool errors', () => {
    const ev = { type: 'item.completed', item: { type: 'tool_result', is_error: true, output: 'ENOENT: no such file' } };
    expect(renderClaudeEvent(ev)).toBe('  ✗ ENOENT: no such file\n');
  });
  it('silently drops successful tool_result items', () => {
    const ev = { type: 'item.completed', item: { type: 'tool_result', status: 'completed', output: 'ok' } };
    expect(renderClaudeEvent(ev)).toBe('');
  });
  it('shows token count for turn.completed', () => {
    const ev = { type: 'turn.completed', usage: { input_tokens: 1000, cached_input_tokens: 500, output_tokens: 200 } };
    expect(renderClaudeEvent(ev)).toBe('  [1700 tokens]\n');
  });
  it('renders command_execution with test summary from aggregated_output', () => {
    const ev = { type: 'item.completed', item: { type: 'command_execution', command: '/bin/zsh -lc npm test', exit_code: 0, status: 'completed', aggregated_output: 'TAP\n# tests 28\n# pass 28\n# fail 0\n# duration_ms 2013' } };
    expect(renderClaudeEvent(ev)).toContain('# tests 28');
    expect(renderClaudeEvent(ev)).toContain('# pass 28');
    expect(renderClaudeEvent(ev)).toContain('# fail 0');
  });
  it('renders command_execution failure', () => {
    const ev = { type: 'item.completed', item: { type: 'command_execution', command: 'npm run build', exit_code: 1, status: 'completed', aggregated_output: '' } };
    expect(renderClaudeEvent(ev)).toContain('✗ exited 1');
  });
});
