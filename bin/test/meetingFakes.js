"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScriptedLlm = exports.MemoryHistory = exports.MemoryCredentials = exports.MemoryWorkspace = void 0;
class MemoryWorkspace {
    files = new Map();
    async readFile(_ws, p) { return this.files.get(p) ?? ''; }
    async writeFile(_ws, p, c) { this.files.set(p, c); }
    async listDirectories(_ws, dir) {
        const prefix = dir.replace(/\/$/, '') + '/';
        return [...new Set([...this.files.keys()].filter(k => k.startsWith(prefix) && k.slice(prefix.length).includes('/')).map(k => k.slice(prefix.length).split('/')[0]))].sort();
    }
    async deleteDirectory(_ws, dir) {
        const prefix = dir.replace(/\/$/, '') + '/';
        for (const k of [...this.files.keys()])
            if (k.startsWith(prefix))
                this.files.delete(k);
    }
    async getWorkflowState() { throw new Error('not used'); }
    async saveWorkflowState() { throw new Error('not used'); }
    async toggleTask() { throw new Error('not used'); }
    async toggleCheckbox() { throw new Error('not used'); }
    async createFeature() { throw new Error('not used'); }
    async deleteFeature() { throw new Error('not used'); }
}
exports.MemoryWorkspace = MemoryWorkspace;
class MemoryCredentials {
    data;
    constructor(data = {}) {
        this.data = data;
    }
    async load() { return JSON.parse(JSON.stringify(this.data)); }
    async save(c) { this.data = JSON.parse(JSON.stringify(c)); }
}
exports.MemoryCredentials = MemoryCredentials;
class MemoryHistory {
    records = [];
    async start(_ws, input) {
        const r = { ...input, id: `run-${this.records.length + 1}`, status: 'running', startedAt: 0, logPath: 'x.log', log: '' };
        this.records.push(r);
        return r;
    }
    appendLog(_ws, id, text) { this.records.find(r => r.id === id).log += text; }
    async finish(_ws, id, patch) { Object.assign(this.records.find(r => r.id === id), patch); }
    async list() { return this.records; }
    async readLog(_ws, id) { return this.records.find(r => r.id === id)?.log ?? ''; }
}
exports.MemoryHistory = MemoryHistory;
// Returns queued responses (or throws queued errors) in order.
class ScriptedLlm {
    provider;
    script;
    models;
    calls = [];
    constructor(provider, script, models = []) {
        this.provider = provider;
        this.script = script;
        this.models = models;
    }
    async completeJson(req) {
        this.calls.push(req);
        const next = this.script.shift();
        if (!next)
            throw new Error('ScriptedLlm: no more responses');
        if (next instanceof Error)
            throw next;
        const json = next.json;
        return { text: next.text ?? JSON.stringify(json), json, model: next.model ?? 'test-model', inputTokens: next.inputTokens ?? 100, outputTokens: next.outputTokens ?? 50 };
    }
    async listModels() { return this.models; }
}
exports.ScriptedLlm = ScriptedLlm;
