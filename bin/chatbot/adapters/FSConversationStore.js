"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.FSConversationStore = void 0;
const fs = __importStar(require("fs/promises"));
const path = __importStar(require("path"));
const crypto = __importStar(require("crypto"));
const CONVERSATIONS_DIR = '.specify/chatbot/conversations';
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TITLE_LEN = 80;
function deriveTitle(text) {
    if (text.length <= MAX_TITLE_LEN)
        return text.trim();
    const truncated = text.slice(0, MAX_TITLE_LEN);
    const lastSpace = truncated.lastIndexOf(' ');
    return lastSpace > 20 ? truncated.slice(0, lastSpace) : truncated;
}
class FSConversationStore {
    dir(projectPath) {
        return path.join(projectPath, CONVERSATIONS_DIR);
    }
    filePath(projectPath, id) {
        return path.join(this.dir(projectPath), `${id}.json`);
    }
    async ensureDir(projectPath) {
        await fs.mkdir(this.dir(projectPath), { recursive: true });
    }
    async atomicWrite(filePath, data) {
        const tmp = filePath + `.tmp.${crypto.randomUUID().slice(0, 8)}`;
        await fs.writeFile(tmp, data, 'utf-8');
        await fs.rename(tmp, filePath);
    }
    async create(projectPath) {
        await this.ensureDir(projectPath);
        const now = new Date().toISOString();
        const conv = {
            id: crypto.randomUUID(),
            projectPath,
            messages: [],
            createdAt: now,
            updatedAt: now,
        };
        await this.atomicWrite(this.filePath(projectPath, conv.id), JSON.stringify(conv, null, 2));
        return conv;
    }
    async get(id, projectPath) {
        if (!this.isSafeId(id))
            return null;
        try {
            const raw = await fs.readFile(this.filePath(projectPath, id), 'utf-8');
            return JSON.parse(raw);
        }
        catch {
            return null;
        }
    }
    async list(projectPath) {
        await this.prune(projectPath);
        const dir = this.dir(projectPath);
        let entries;
        try {
            entries = await fs.readdir(dir);
        }
        catch {
            return [];
        }
        const conversations = [];
        for (const entry of entries) {
            if (!entry.endsWith('.json'))
                continue;
            try {
                const raw = await fs.readFile(path.join(dir, entry), 'utf-8');
                conversations.push(JSON.parse(raw));
            }
            catch {
                // skip corrupted files
            }
        }
        conversations.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        return conversations;
    }
    async appendMessage(conversationId, projectPath, message) {
        const conv = await this.get(conversationId, projectPath);
        if (!conv)
            throw new Error(`Conversation ${conversationId} not found`);
        conv.messages.push(message);
        conv.updatedAt = new Date().toISOString();
        if (!conv.title && message.role === 'user') {
            conv.title = deriveTitle(message.content);
        }
        await this.atomicWrite(this.filePath(projectPath, conversationId), JSON.stringify(conv, null, 2));
    }
    async updateLastMessage(conversationId, projectPath, update) {
        const conv = await this.get(conversationId, projectPath);
        if (!conv || conv.messages.length === 0)
            return;
        const last = conv.messages[conv.messages.length - 1];
        Object.assign(last, update);
        conv.updatedAt = new Date().toISOString();
        await this.atomicWrite(this.filePath(projectPath, conversationId), JSON.stringify(conv, null, 2));
    }
    async delete(conversationId, projectPath) {
        if (!this.isSafeId(conversationId))
            return;
        try {
            await fs.unlink(this.filePath(projectPath, conversationId));
        }
        catch {
            // already gone
        }
    }
    async prune(projectPath) {
        const dir = this.dir(projectPath);
        let entries;
        try {
            entries = await fs.readdir(dir);
        }
        catch {
            return 0;
        }
        let pruned = 0;
        const cutoff = Date.now() - TTL_MS;
        for (const entry of entries) {
            if (!entry.endsWith('.json'))
                continue;
            try {
                const raw = await fs.readFile(path.join(dir, entry), 'utf-8');
                const conv = JSON.parse(raw);
                if (new Date(conv.updatedAt).getTime() < cutoff) {
                    await fs.unlink(path.join(dir, entry));
                    pruned++;
                }
            }
            catch {
                // skip
            }
        }
        return pruned;
    }
    isSafeId(id) {
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
    }
}
exports.FSConversationStore = FSConversationStore;
