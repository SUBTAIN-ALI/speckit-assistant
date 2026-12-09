#!/usr/bin/env node
/**
 * Local mock EPS MCP server + Business Owner Dashboard for development/testing.
 *
 * Usage:
 *   cd eps-mock && npm start                    # listens on :4100
 *   PORT=4200 npm start                         # custom port
 *
 * Then set in .env.local:
 *   EPS_MCP_URL_STAGING=http://localhost:4100/mcp
 *
 * Owner dashboard:  http://localhost:4100/
 * MCP endpoint:     http://localhost:4100/mcp
 *
 * Use any token matching eps_mcp_* in the app (e.g. eps_mcp_local_test).
 */

import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const PORT = Number(process.env.PORT) || 4100;

// ── In-memory state ────────────────────────────────────────────────────

const requirements = new Map();
const messages = new Map();

function seed() {
  const now = new Date().toISOString();
  for (const r of [
    { id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d', title: 'Order CSV Export', businessOutcome: 'Allow warehouse managers to export all orders as CSV for monthly reconciliation with the ERP system.', acceptanceCriteria: ['Download button on the Orders page triggers a CSV export', 'CSV includes order ID, date, customer, items, total, and status columns', 'Export completes within 10 seconds for up to 50,000 orders', 'File uses UTF-8 encoding with BOM for Excel compatibility'], stage: 'plan_review', released: true },
    { id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e', title: 'Real-time Inventory Alerts', businessOutcome: 'Notify procurement when any SKU drops below its reorder threshold so we never stock out on fast-moving items.', acceptanceCriteria: ['Email alert sent within 5 minutes of stock crossing the threshold', 'Alert includes SKU, current quantity, reorder point, and suggested order quantity', 'Procurement can configure per-SKU thresholds in the admin UI', 'Alert history is visible in a dashboard for the last 90 days'], stage: 'plan_review', released: true },
    { id: 'c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e7f', title: 'Customer Self-Service Returns Portal', businessOutcome: 'Reduce support ticket volume by 40% by letting customers initiate and track returns without contacting support.', acceptanceCriteria: ['Customer can initiate a return from their order history within 30 days of delivery', 'System generates a prepaid return shipping label', 'Customer receives email updates at each return stage', 'Refund is processed within 48 hours of warehouse receiving the item'], stage: 'requirement', released: true },
  ]) {
    requirements.set(r.id, { ...r, velocity: null, sdlcManifest: {}, compliance: {}, createdAt: now, updatedAt: now });
  }
}
seed();

function getMessages(id) {
  if (!messages.has(id)) messages.set(id, []);
  return messages.get(id);
}

// ── Auth helper ────────────────────────────────────────────────────────

function checkAuth(req) {
  const auth = req.headers['authorization'] || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  if (!token || !/^eps_mcp_[A-Za-z0-9_-]+$/.test(token)) {
    return { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized: missing, invalid, expired, or revoked token' } };
  }
  return null;
}

// ── Build MCP server ───────────────────────────────────────────────────

function buildMcpServer() {
  const server = new McpServer({ name: 'EPS Requirements (Mock)', version: '1.0.0' });

  server.tool('list_released_requirements', {}, async () => {
    const released = [...requirements.values()].filter(r => r.released);
    return { content: [{ type: 'text', text: JSON.stringify(released) }] };
  });

  server.tool('get_requirement', { requirement_id: z.string().uuid() }, async ({ requirement_id }) => {
    const req = requirements.get(requirement_id);
    if (!req?.released) return { content: [{ type: 'text', text: JSON.stringify({ error: 'Requirement not found' }) }], isError: true };
    return { content: [{ type: 'text', text: JSON.stringify(req) }] };
  });

  server.tool('get_messages', { requirement_id: z.string().uuid(), since: z.string().optional() }, async ({ requirement_id, since }) => {
    if (!requirements.get(requirement_id)?.released) return { content: [{ type: 'text', text: JSON.stringify({ error: 'Requirement not found' }) }], isError: true };
    let msgs = getMessages(requirement_id);
    if (since) {
      const threshold = Date.parse(since);
      if (!isNaN(threshold)) msgs = msgs.filter(m => Date.parse(m.createdAt) > threshold);
    }
    return { content: [{ type: 'text', text: JSON.stringify(msgs) }] };
  });

  server.tool('update_status', {
    requirement_id: z.string().uuid(),
    stage: z.enum(['requirement', 'spec', 'plan_review', 'ai_dev', 'uat', 'prod']).optional(),
    velocity: z.string().optional(),
    manifest: z.record(z.unknown()).optional(),
  }, async ({ requirement_id, stage, velocity, manifest }) => {
    const req = requirements.get(requirement_id);
    if (!req?.released) return { content: [{ type: 'text', text: JSON.stringify({ error: 'Requirement not found' }) }], isError: true };
    if (stage) req.stage = stage;
    if (velocity !== undefined) req.velocity = velocity;
    if (manifest) req.sdlcManifest = { ...req.sdlcManifest, ...manifest };
    req.updatedAt = new Date().toISOString();
    console.log(`  ← update_status ${requirement_id.slice(0, 8)}… stage=${req.stage} velocity=${req.velocity}`);
    return { content: [{ type: 'text', text: JSON.stringify({ ok: true }) }] };
  });

  server.tool('set_compliance', {
    requirement_id: z.string().uuid(),
    checks: z.record(z.boolean()),
  }, async ({ requirement_id, checks }) => {
    const req = requirements.get(requirement_id);
    if (!req?.released) return { content: [{ type: 'text', text: JSON.stringify({ error: 'Requirement not found' }) }], isError: true };
    req.compliance = { ...req.compliance, ...checks };
    req.updatedAt = new Date().toISOString();
    console.log(`  ← set_compliance ${requirement_id.slice(0, 8)}… checks=${JSON.stringify(checks)}`);
    return { content: [{ type: 'text', text: JSON.stringify({ ok: true }) }] };
  });

  server.tool('post_message', {
    requirement_id: z.string().uuid(),
    type: z.enum(['update', 'question']),
    body: z.string().min(1).max(5000),
  }, async ({ requirement_id, type, body }) => {
    if (!requirements.get(requirement_id)?.released) return { content: [{ type: 'text', text: JSON.stringify({ error: 'Requirement not found' }) }], isError: true };
    const msg = { id: randomUUID(), requirementId: requirement_id, author: 'dev', type, body, createdAt: new Date().toISOString() };
    getMessages(requirement_id).push(msg);
    console.log(`  ← post_message ${requirement_id.slice(0, 8)}… type=${type} body="${body.slice(0, 60)}…"`);
    return { content: [{ type: 'text', text: JSON.stringify({ ok: true }) }] };
  });

  return server;
}

// ── REST API for admin dashboard ───────────────────────────────────────

async function handleApi(req, res, url) {
  res.setHeader('Content-Type', 'application/json');
  const path = url.pathname;

  // GET /api/requirements
  if (req.method === 'GET' && path === '/api/requirements') {
    const list = [...requirements.values()].map(r => ({
      ...r,
      messages: getMessages(r.id),
      pendingQuestions: getMessages(r.id).filter(m => m.type === 'question' && m.author === 'dev' && !getMessages(r.id).some(a => a.type === 'answer' && a.author === 'business' && Date.parse(a.createdAt) > Date.parse(m.createdAt))),
    }));
    res.writeHead(200);
    res.end(JSON.stringify(list));
    return;
  }

  // POST /api/requirements  — create new requirement
  if (req.method === 'POST' && path === '/api/requirements') {
    const body = await readBody(req);
    if (!body.title?.trim() || !body.businessOutcome?.trim()) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: 'Title and business outcome are required.' }));
      return;
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    requirements.set(id, {
      id, title: body.title.trim(), businessOutcome: body.businessOutcome.trim(),
      acceptanceCriteria: (body.acceptanceCriteria || []).filter(a => a.trim()),
      stage: 'requirement', released: false,
      velocity: null, sdlcManifest: {}, compliance: {},
      createdAt: now, updatedAt: now,
    });
    console.log(`  + Created requirement ${id.slice(0, 8)}… "${body.title.trim()}"`);
    res.writeHead(201);
    res.end(JSON.stringify(requirements.get(id)));
    return;
  }

  // PUT /api/requirements/:id  — update (release, edit, change stage)
  if (req.method === 'PUT' && path.startsWith('/api/requirements/')) {
    const id = path.split('/')[3];
    const r = requirements.get(id);
    if (!r) { res.writeHead(404); res.end(JSON.stringify({ error: 'Not found' })); return; }
    const body = await readBody(req);
    if (body.title !== undefined) r.title = body.title.trim();
    if (body.businessOutcome !== undefined) r.businessOutcome = body.businessOutcome.trim();
    if (body.acceptanceCriteria !== undefined) r.acceptanceCriteria = body.acceptanceCriteria.filter(a => a.trim());
    if (body.released !== undefined) {
      r.released = !!body.released;
      if (r.released && r.stage === 'requirement') r.stage = 'plan_review';
    }
    if (body.stage !== undefined) r.stage = body.stage;
    r.updatedAt = new Date().toISOString();
    console.log(`  ~ Updated requirement ${id.slice(0, 8)}… released=${r.released} stage=${r.stage}`);
    res.writeHead(200);
    res.end(JSON.stringify(r));
    return;
  }

  // DELETE /api/requirements/:id
  if (req.method === 'DELETE' && path.startsWith('/api/requirements/')) {
    const id = path.split('/')[3];
    if (!requirements.has(id)) { res.writeHead(404); res.end(JSON.stringify({ error: 'Not found' })); return; }
    requirements.delete(id);
    messages.delete(id);
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // GET /api/messages/:requirementId
  if (req.method === 'GET' && path.startsWith('/api/messages/')) {
    const id = path.split('/')[3];
    res.writeHead(200);
    res.end(JSON.stringify(getMessages(id)));
    return;
  }

  // POST /api/messages/:requirementId  — owner posts an answer
  if (req.method === 'POST' && path.startsWith('/api/messages/')) {
    const id = path.split('/')[3];
    if (!requirements.has(id)) { res.writeHead(404); res.end(JSON.stringify({ error: 'Requirement not found' })); return; }
    const body = await readBody(req);
    if (!body.body?.trim()) { res.writeHead(400); res.end(JSON.stringify({ error: 'Message body is required.' })); return; }
    const msg = {
      id: randomUUID(), requirementId: id,
      author: 'business', type: body.type || 'answer',
      body: body.body.trim(), createdAt: new Date().toISOString(),
    };
    getMessages(id).push(msg);
    console.log(`  → Owner posted ${msg.type} to ${id.slice(0, 8)}…: "${msg.body.slice(0, 60)}…"`);
    res.writeHead(201);
    res.end(JSON.stringify(msg));
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'API endpoint not found' }));
}

// ── Admin dashboard HTML ───────────────────────────────────────────────

function dashboardHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>EPS Owner Dashboard (Mock)</title>
<style>
:root {
  --bg: #f8f9fb; --surface: #fff; --surface-2: #f0f2f5;
  --fg: #1a1d23; --muted: #6b7280; --faint: #9ca3af;
  --border: #e5e7eb; --border-strong: #d1d5db;
  --accent: #0f766e; --accent-soft: #ccfbf1; --accent-fg: #fff;
  --red: #dc2626; --red-soft: #fef2f2;
  --amber: #d97706; --amber-soft: #fffbeb;
  --green: #16a34a; --green-soft: #f0fdf4;
  --blue: #2563eb; --blue-soft: #eff6ff;
  --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --shadow: 0 1px 3px rgba(0,0,0,.08);
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg: #0f1117; --surface: #1a1d27; --surface-2: #252830;
  --fg: #e5e7eb; --muted: #9ca3af; --faint: #6b7280;
  --border: #2d3039; --border-strong: #3f4350;
  --accent: #2dd4bf; --accent-soft: #042f2e; --accent-fg: #000;
  --red: #f87171; --red-soft: #2a1215;
  --amber: #fbbf24; --amber-soft: #2a2008;
  --green: #4ade80; --green-soft: #0a2a15;
  --blue: #60a5fa; --blue-soft: #0c1a3a;
  --shadow: 0 1px 3px rgba(0,0,0,.3);
  color-scheme: dark;
}}
* { box-sizing: border-box; margin: 0; }
body { font-family: var(--sans); background: var(--bg); color: var(--fg); font-size: 14px; line-height: 1.5; }
.wrap { max-width: 1100px; margin: 0 auto; padding: 0 16px; }
header { background: var(--surface); border-bottom: 1px solid var(--border); padding: 12px 0; position: sticky; top: 0; z-index: 10; }
header .inner { display: flex; align-items: center; gap: 12px; }
header h1 { font-size: 16px; font-weight: 700; }
header .badge { font-size: 11px; font-weight: 600; background: var(--accent); color: var(--accent-fg); border-radius: 999px; padding: 2px 8px; }
header .spacer { flex: 1; }
.btn { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--surface); color: var(--fg); font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.btn:hover { background: var(--surface-2); }
.btn.primary { background: var(--accent); color: var(--accent-fg); border-color: var(--accent); }
.btn.primary:hover { opacity: .9; }
.btn.danger { color: var(--red); }
.btn.sm { padding: 4px 10px; font-size: 12px; }
main { padding: 20px 0 60px; }
.grid { display: grid; gap: 16px; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow); overflow: hidden; }
.card-header { padding: 14px 16px; border-bottom: 1px solid var(--border); display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.card-header h3 { font-size: 15px; font-weight: 700; flex: 1; min-width: 0; }
.card-body { padding: 16px; }
.stage-badge { font-size: 11px; font-weight: 700; border-radius: 999px; padding: 3px 10px; text-transform: uppercase; letter-spacing: .04em; }
.stage-requirement { background: var(--surface-2); color: var(--muted); }
.stage-spec, .stage-plan_review { background: var(--blue-soft); color: var(--blue); }
.stage-ai_dev { background: var(--amber-soft); color: var(--amber); }
.stage-uat { background: var(--accent-soft); color: var(--accent); }
.stage-prod { background: var(--green-soft); color: var(--green); }
.released-badge { font-size: 11px; font-weight: 600; border-radius: 999px; padding: 2px 8px; }
.released-yes { background: var(--green-soft); color: var(--green); }
.released-no { background: var(--red-soft); color: var(--red); }
.field { display: block; width: 100%; padding: 8px 12px; border: 1px solid var(--border-strong); border-radius: 8px; background: var(--surface); color: var(--fg); font-size: 13px; font-family: var(--sans); resize: vertical; }
.field:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
label { display: block; font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 4px; }
.form-row { margin-bottom: 12px; }
.meta { font-size: 12px; color: var(--muted); font-family: var(--mono); }
.compliance-grid { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.compliance-chip { font-size: 11px; font-weight: 600; border-radius: 6px; padding: 3px 8px; }
.compliance-pass { background: var(--green-soft); color: var(--green); }
.compliance-fail { background: var(--red-soft); color: var(--red); }
.msg-list { max-height: 350px; overflow-y: auto; }
.msg { padding: 10px 14px; border-bottom: 1px solid var(--border); }
.msg:last-child { border-bottom: none; }
.msg-author { font-size: 12px; font-weight: 700; }
.msg-author.dev { color: var(--blue); }
.msg-author.business { color: var(--accent); }
.msg-type { font-size: 11px; font-weight: 600; border-radius: 4px; padding: 1px 6px; margin-left: 6px; }
.msg-type.question { background: var(--amber-soft); color: var(--amber); }
.msg-type.update { background: var(--blue-soft); color: var(--blue); }
.msg-type.answer { background: var(--green-soft); color: var(--green); }
.msg-body { margin-top: 4px; white-space: pre-wrap; word-break: break-word; }
.msg-time { font-size: 11px; color: var(--faint); margin-left: 8px; }
.empty { text-align: center; padding: 24px; color: var(--muted); }
.velocity-bar { margin-top: 8px; }
.velocity-label { font-size: 12px; font-weight: 600; color: var(--muted); }
.manifest-pre { font-family: var(--mono); font-size: 12px; background: var(--surface-2); border-radius: 8px; padding: 10px 12px; overflow-x: auto; margin-top: 6px; white-space: pre-wrap; word-break: break-word; max-height: 200px; overflow-y: auto; }
.tabs { display: flex; gap: 0; border-bottom: 1px solid var(--border); margin-bottom: 16px; }
.tab { padding: 8px 16px; font-size: 13px; font-weight: 600; color: var(--muted); cursor: pointer; border-bottom: 2px solid transparent; background: none; border-top: none; border-left: none; border-right: none; }
.tab.active { color: var(--accent); border-bottom-color: var(--accent); }
.hidden { display: none !important; }
.question-alert { background: var(--amber-soft); border: 1px solid var(--amber); border-radius: 8px; padding: 10px 14px; margin-bottom: 12px; font-size: 13px; display: flex; align-items: center; gap: 8px; }
.question-alert::before { content: '?'; font-weight: 800; font-size: 16px; color: var(--amber); }
.section-title { font-size: 13px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; margin: 20px 0 10px; }
.answer-form { display: flex; gap: 8px; margin-top: 8px; }
.answer-form .field { flex: 1; }
dialog { border: none; border-radius: 14px; background: var(--surface); color: var(--fg); box-shadow: 0 8px 40px rgba(0,0,0,.2); padding: 0; max-width: 560px; width: calc(100% - 32px); }
dialog::backdrop { background: rgba(0,0,0,.4); }
dialog .dialog-header { padding: 16px 20px; border-bottom: 1px solid var(--border); font-weight: 700; font-size: 16px; }
dialog .dialog-body { padding: 20px; }
dialog .dialog-footer { padding: 12px 20px; border-top: 1px solid var(--border); display: flex; justify-content: flex-end; gap: 8px; }
.criteria-list { list-style: none; padding: 0; }
.criteria-list li { display: flex; align-items: start; gap: 8px; padding: 4px 0; }
.criteria-list li::before { content: '\\2713'; color: var(--accent); font-weight: 700; flex-shrink: 0; margin-top: 1px; }
.criteria-input-list { list-style: none; padding: 0; }
.criteria-input-list li { display: flex; gap: 6px; margin-bottom: 6px; }
.criteria-input-list .field { flex: 1; }
</style>
</head>
<body>
<header><div class="wrap inner">
  <h1>EPS Owner Dashboard</h1>
  <span class="badge">MOCK</span>
  <span class="spacer"></span>
  <span class="meta" style="font-size:11px">MCP endpoint: localhost:${PORT}/mcp</span>
  <button class="btn primary" onclick="showCreate()">+ New requirement</button>
</div></header>

<main class="wrap">
  <div id="app"></div>
</main>

<dialog id="createDialog">
  <div class="dialog-header">Create requirement</div>
  <form id="createForm" onsubmit="return handleCreate(event)">
    <div class="dialog-body">
      <div class="form-row"><label>Title</label><input class="field" id="cTitle" required placeholder="e.g. Order CSV Export"></div>
      <div class="form-row"><label>Business outcome</label><textarea class="field" id="cOutcome" rows="3" required placeholder="What should this achieve?"></textarea></div>
      <div class="form-row"><label>Acceptance criteria</label>
        <ul class="criteria-input-list" id="cCriteria"><li><input class="field" placeholder="Criterion 1"><button type="button" class="btn sm danger" onclick="this.parentElement.remove()">x</button></li></ul>
        <button type="button" class="btn sm" onclick="addCriterion()" style="margin-top:4px">+ Add criterion</button>
      </div>
      <div class="form-row"><label><input type="checkbox" id="cRelease"> Release immediately (make visible to dev pipeline)</label></div>
    </div>
    <div class="dialog-footer"><button type="button" class="btn" onclick="createDialog.close()">Cancel</button><button type="submit" class="btn primary">Create</button></div>
  </form>
</dialog>

<script>
const API = '';
let data = [];

async function load() {
  data = await fetch(API + '/api/requirements').then(r => r.json());
  render();
}

function render() {
  const app = document.getElementById('app');
  if (!data.length) { app.innerHTML = '<div class="empty"><p>No requirements yet. Click <strong>+ New requirement</strong> to create one.</p></div>'; return; }
  app.innerHTML = data.map(r => renderCard(r)).join('');
}

function renderCard(r) {
  const checks = Object.entries(r.compliance || {});
  const msgs = r.messages || [];
  const pending = msgs.filter(m => m.type === 'question' && m.author === 'dev' && !msgs.some(a => a.type === 'answer' && a.author === 'business' && new Date(a.createdAt) > new Date(m.createdAt)));
  const hasQuestion = pending.length > 0;

  return \`<div class="card" style="margin-bottom:16px" id="req-\${r.id}">
    <div class="card-header">
      <h3>\${esc(r.title)}</h3>
      <span class="stage-badge stage-\${r.stage}">\${r.stage.replace('_', ' ')}</span>
      <span class="released-badge \${r.released ? 'released-yes' : 'released-no'}">\${r.released ? 'Released' : 'Draft'}</span>
      \${!r.released ? \`<button class="btn sm primary" onclick="release('\${r.id}')">Release</button>\` : ''}
      \${!r.released ? \`<button class="btn sm" onclick="editReq('\${r.id}')">Edit</button>\` : ''}
      <button class="btn sm danger" onclick="deleteReq('\${r.id}')">Delete</button>
    </div>
    <div class="card-body">

      \${hasQuestion ? \`<div class="question-alert">Developer has \${pending.length} unanswered question(s) — scroll down to respond</div>\` : ''}

      <div class="section-title">Business outcome</div>
      <p style="white-space:pre-wrap;word-break:break-word">\${esc(r.businessOutcome)}</p>

      \${r.acceptanceCriteria.length ? \`<div class="section-title">Acceptance criteria</div><ul class="criteria-list">\${r.acceptanceCriteria.map(a => \`<li>\${esc(a)}</li>\`).join('')}</ul>\` : ''}

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px">
        <div>
          <div class="section-title">Development status</div>
          <div class="velocity-label">Stage: <strong>\${r.stage.replace('_', ' ')}</strong></div>
          \${r.velocity ? \`<div class="velocity-label">Progress: <strong>\${esc(r.velocity)}</strong></div>\` : '<div class="velocity-label">Progress: <em>Not reported</em></div>'}
        </div>
        <div>
          <div class="section-title">Compliance</div>
          \${checks.length ? \`<div class="compliance-grid">\${checks.map(([k,v]) => \`<span class="compliance-chip \${v ? 'compliance-pass' : 'compliance-fail'}">\${k.replace(/_/g,' ')} \${v ? '\\u2713' : '\\u2717'}</span>\`).join('')}</div>\` : '<div class="meta">No checks reported yet</div>'}
        </div>
      </div>

      \${Object.keys(r.sdlcManifest || {}).length ? \`<div class="section-title">SDLC manifest</div><div class="manifest-pre">\${esc(JSON.stringify(r.sdlcManifest, null, 2))}</div>\` : ''}

      <div class="section-title">Conversation</div>
      <div class="msg-list" style="border:1px solid var(--border);border-radius:8px;margin-bottom:8px">
        \${msgs.length ? msgs.map(m => \`<div class="msg">
          <span class="msg-author \${m.author}">\${m.author === 'dev' ? 'Developer' : 'You (Owner)'}</span>
          <span class="msg-type \${m.type}">\${m.type}</span>
          <span class="msg-time">\${new Date(m.createdAt).toLocaleString()}</span>
          <div class="msg-body">\${esc(m.body)}</div>
        </div>\`).join('') : '<div class="empty">No messages yet</div>'}
      </div>

      <div class="answer-form">
        <input class="field" id="answer-\${r.id}" placeholder="Type your answer or comment…">
        <button class="btn primary" onclick="sendAnswer('\${r.id}')">Send answer</button>
      </div>

      <div class="meta" style="margin-top:12px">ID: \${r.id} &middot; Updated: \${new Date(r.updatedAt).toLocaleString()}</div>
    </div>
  </div>\`;
}

function esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

function showCreate() { document.getElementById('createDialog').showModal(); }
function addCriterion() {
  const li = document.createElement('li');
  li.innerHTML = '<input class="field" placeholder="Criterion"><button type="button" class="btn sm danger" onclick="this.parentElement.remove()">x</button>';
  document.getElementById('cCriteria').appendChild(li);
}

async function handleCreate(e) {
  e.preventDefault();
  const criteria = [...document.querySelectorAll('#cCriteria input')].map(i => i.value).filter(v => v.trim());
  const body = { title: document.getElementById('cTitle').value, businessOutcome: document.getElementById('cOutcome').value, acceptanceCriteria: criteria };
  const r = await fetch(API + '/api/requirements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  if (document.getElementById('cRelease').checked) {
    await fetch(API + '/api/requirements/' + r.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ released: true }) });
  }
  document.getElementById('createDialog').close();
  document.getElementById('createForm').reset();
  document.getElementById('cCriteria').innerHTML = '<li><input class="field" placeholder="Criterion 1"><button type="button" class="btn sm danger" onclick="this.parentElement.remove()">x</button></li>';
  await load();
}

async function release(id) {
  await fetch(API + '/api/requirements/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ released: true }) });
  await load();
}

async function deleteReq(id) {
  if (!confirm('Delete this requirement? This cannot be undone.')) return;
  await fetch(API + '/api/requirements/' + id, { method: 'DELETE' });
  await load();
}

async function editReq(id) {
  const r = data.find(d => d.id === id);
  if (!r) return;
  const title = prompt('Title:', r.title);
  if (title === null) return;
  const outcome = prompt('Business outcome:', r.businessOutcome);
  if (outcome === null) return;
  await fetch(API + '/api/requirements/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, businessOutcome: outcome }) });
  await load();
}

async function sendAnswer(id) {
  const input = document.getElementById('answer-' + id);
  const body = input.value.trim();
  if (!body) return;
  await fetch(API + '/api/messages/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body, type: 'answer' }) });
  input.value = '';
  await load();
  const card = document.getElementById('req-' + id);
  if (card) { const list = card.querySelector('.msg-list'); if (list) list.scrollTop = list.scrollHeight; }
}

// Auto-refresh every 5 seconds
setInterval(load, 5000);
load();
</script>
</body>
</html>`;
}

// ── HTTP server ────────────────────────────────────────────────────────

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString())); } catch { resolve({}); } });
    req.on('error', reject);
  });
}

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // Dashboard
  if ((url.pathname === '/' || url.pathname === '/index.html') && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(dashboardHtml());
    return;
  }

  // REST API for dashboard
  if (url.pathname.startsWith('/api/')) {
    await handleApi(req, res, url);
    return;
  }

  // MCP endpoint
  if (url.pathname === '/mcp' || url.pathname === '/mcp/') {
    if (req.method === 'POST') {
      const authError = checkAuth(req);
      if (authError) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(authError));
        return;
      }
      const mcpServer = buildMcpServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => { transport.close().catch(() => {}); mcpServer.close().catch(() => {}); });
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, await readBody(req));
    } else if (req.method === 'DELETE') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Session deletion not supported (stateless mock)' } }));
    } else {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Method not allowed' }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

httpServer.listen(PORT, () => {
  console.log(`\n  EPS Mock Server running on port ${PORT}\n`);
  console.log(`  Owner dashboard:  http://localhost:${PORT}/`);
  console.log(`  MCP endpoint:     http://localhost:${PORT}/mcp\n`);
  console.log('  Seed requirements:');
  for (const r of requirements.values()) console.log(`    ${r.id.slice(0, 8)}…  ${r.title} (${r.stage}, ${r.released ? 'released' : 'draft'})`);
  console.log(`\n  Any eps_mcp_* token is accepted.`);
  console.log(`  Add to .env.local: EPS_MCP_URL_STAGING=http://localhost:${PORT}/mcp\n`);
});
