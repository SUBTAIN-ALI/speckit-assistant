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
exports.FSKnowledgeStore = void 0;
const fs = __importStar(require("fs/promises"));
const path = __importStar(require("path"));
const KNOWLEDGE_DIR = '.specify/chatbot/knowledge';
const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+)*$/;
function parseFrontmatter(raw) {
    const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!match)
        return { title: '', updatedAt: '', content: raw.trim() };
    const meta = match[1];
    const content = match[2].trim();
    const title = /^title:\s*(.+)$/m.exec(meta)?.[1]?.trim() ?? '';
    const updatedAt = /^updatedAt:\s*(.+)$/m.exec(meta)?.[1]?.trim() ?? '';
    return { title, updatedAt, content };
}
function toMarkdown(topic) {
    return `---\ntitle: ${topic.title}\nupdatedAt: ${topic.updatedAt}\n---\n\n${topic.content}\n`;
}
class FSKnowledgeStore {
    dir(projectPath) {
        return path.join(projectPath, KNOWLEDGE_DIR);
    }
    filePath(projectPath, slug) {
        return path.join(this.dir(projectPath), `${slug}.md`);
    }
    validateSlug(slug) {
        if (!SLUG_REGEX.test(slug)) {
            throw new Error(`Invalid knowledge slug: "${slug}". Use lowercase letters, numbers, and hyphens only.`);
        }
        if (slug.includes('..') || slug.includes('/') || slug.includes('\\')) {
            throw new Error(`Invalid knowledge slug: "${slug}". Path traversal not allowed.`);
        }
    }
    async list(projectPath) {
        const dir = this.dir(projectPath);
        let entries;
        try {
            entries = await fs.readdir(dir);
        }
        catch {
            return [];
        }
        const topics = [];
        for (const entry of entries) {
            if (!entry.endsWith('.md'))
                continue;
            const slug = entry.replace(/\.md$/, '');
            try {
                const raw = await fs.readFile(path.join(dir, entry), 'utf-8');
                const { title, updatedAt, content } = parseFrontmatter(raw);
                topics.push({ slug, title, updatedAt, content });
            }
            catch {
                // skip
            }
        }
        topics.sort((a, b) => a.slug.localeCompare(b.slug));
        return topics;
    }
    async get(projectPath, slug) {
        try {
            const raw = await fs.readFile(this.filePath(projectPath, slug), 'utf-8');
            const { title, updatedAt, content } = parseFrontmatter(raw);
            return { slug, title, updatedAt, content };
        }
        catch {
            return null;
        }
    }
    async prepareChange(projectPath, slug, title, proposedContent) {
        const existing = await this.get(projectPath, slug);
        if (!existing) {
            return { slug, title, previousContent: null, proposedContent, isConflict: false };
        }
        const existingParagraphs = existing.content.split(/\n\n+/).map(p => p.trim()).filter(Boolean);
        const proposedParagraphs = proposedContent.split(/\n\n+/).map(p => p.trim()).filter(Boolean);
        const hasLostContent = existingParagraphs.some(ep => {
            if (proposedContent.includes(ep))
                return false;
            return !proposedParagraphs.some(pp => pp.includes(ep) || ep.includes(pp));
        });
        return {
            slug,
            title,
            previousContent: existing.content,
            proposedContent,
            isConflict: hasLostContent,
        };
    }
    async save(projectPath, topic) {
        this.validateSlug(topic.slug);
        await fs.mkdir(this.dir(projectPath), { recursive: true });
        await fs.writeFile(this.filePath(projectPath, topic.slug), toMarkdown(topic), 'utf-8');
    }
    async delete(projectPath, slug) {
        try {
            await fs.unlink(this.filePath(projectPath, slug));
        }
        catch {
            // already gone
        }
    }
    async hasChanged(projectPath, slug, expectedContent) {
        const current = await this.get(projectPath, slug);
        if (!current && expectedContent === null)
            return false;
        if (!current && expectedContent !== null)
            return true;
        if (current && expectedContent === null)
            return true;
        return current.content !== expectedContent;
    }
}
exports.FSKnowledgeStore = FSKnowledgeStore;
