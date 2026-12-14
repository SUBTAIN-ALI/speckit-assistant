import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, it, vi } from 'vitest';

it('exchanges all six EPS tools with an isolated real HTTP mock server', async () => {
  const port = 42000 + Math.floor(Math.random() * 10000);
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['eps-mock/server.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Mock server startup timed out')), 5000);
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Mock exited: ${code}`)); });
      child.stdout.on('data', chunk => {
        if (String(chunk).includes('EPS Mock Server running')) { clearTimeout(timer); resolve(); }
      });
    });
    vi.stubEnv('EPS_MCP_URL_STAGING', `${base}/mcp`);
    vi.resetModules();
    const { EpsMcpGateway } = await import('./EpsMcpGateway');
    const gateway = new EpsMcpGateway({ get: async () => 'eps_mcp_integration_test', set: async () => {} });
    const admin = async (path: string, body: object, method = 'POST') => {
      const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      expect(response.ok).toBe(true);
      return response.json();
    };
    await gateway.test('staging');
    const requirement = await admin('/api/requirements', { title: 'Integration test', businessOutcome: 'Verify MCP', acceptanceCriteria: ['All tools work'] });
    const id = requirement.id;
    const call = (tool: string, args: Record<string, unknown> = {}) => gateway.call('staging', tool, args);
    expect(await call('list_released_requirements')).not.toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    for (const [tool, args] of [
      ['get_requirement', {}], ['get_messages', {}], ['update_status', { stage: 'ai_dev' }],
      ['set_compliance', { checks: { docs: true } }], ['post_message', { type: 'update', body: 'Hidden' }],
    ] as const) {
      await expect(call(tool, { requirement_id: id, ...args })).rejects.toMatchObject({ kind: 'tool' });
    }
    await admin(`/api/requirements/${id}`, { released: true }, 'PUT');
    expect(await call('list_released_requirements')).toEqual(expect.arrayContaining([expect.objectContaining({ id })]));
    for (const stage of ['ai_dev', 'uat', 'prod']) {
      await call('update_status', { requirement_id: id, stage, velocity: '100%', manifest: { tests: 'passing' } });
      expect(await call('get_requirement', { requirement_id: id })).toMatchObject({ stage, velocity: '100%', sdlcManifest: { tests: 'passing' } });
    }
    await call('set_compliance', { requirement_id: id, checks: { docs: true, pci: false } });
    await call('set_compliance', { requirement_id: id, checks: { accessibility: true } });
    expect(await call('get_requirement', { requirement_id: id })).toMatchObject({ compliance: { docs: true, pci: false, accessibility: true } });
    await call('post_message', { requirement_id: id, type: 'update', body: 'Tests completed' });
    await call('post_message', { requirement_id: id, type: 'question', body: 'Accept delivery?' });
    const answer = await admin(`/api/messages/${id}`, { body: 'Accepted' });
    const messages = await call('get_messages', { requirement_id: id }) as { id: string }[];
    expect(messages).toHaveLength(3);
    expect(messages).toEqual(expect.arrayContaining([expect.objectContaining({ id: answer.id, author: 'business', type: 'answer' })]));
    expect(await call('get_messages', { requirement_id: id, since: new Date(Date.parse(answer.createdAt) + 1000).toISOString() })).toEqual([]);
    await expect(call('update_status', { requirement_id: id, stage: 'invalid' })).rejects.toMatchObject({ kind: 'tool' });
    const unauthorized = new EpsMcpGateway({ get: async () => 'invalid', set: async () => {} });
    await expect(unauthorized.test('staging')).rejects.toMatchObject({ kind: 'auth' });
  } finally {
    const exited = once(child, 'exit');
    if (child.exitCode === null) { child.kill(); await exited; }
    vi.unstubAllEnvs();
    vi.resetModules();
  }
}, 20000);
