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
exports.ChatbotService = void 0;
const crypto = __importStar(require("crypto"));
const MAX_HISTORY_EXCHANGES = 10;
const MAX_HISTORY_CHARS = 8000;
const MAX_MSG_CHARS = 500;
class ChatbotService {
    conversationStore;
    knowledgeStore;
    agentRunner;
    activeResponses = new Map();
    constructor(conversationStore, knowledgeStore, agentRunner) {
        this.conversationStore = conversationStore;
        this.knowledgeStore = knowledgeStore;
        this.agentRunner = agentRunner;
    }
    async chat(request) {
        const { message, projectPath } = request;
        let conversation;
        if (request.conversationId) {
            const existing = await this.conversationStore.get(request.conversationId, projectPath);
            if (!existing)
                throw new Error('Conversation not found or expired');
            conversation = existing;
        }
        else {
            conversation = await this.conversationStore.create(projectPath);
        }
        const existing = this.activeResponses.get(conversation.id);
        if (existing) {
            existing.stop();
            this.activeResponses.delete(conversation.id);
        }
        const userMessage = {
            id: crypto.randomUUID(),
            role: 'user',
            content: message,
            status: 'complete',
            createdAt: new Date().toISOString(),
        };
        await this.conversationStore.appendMessage(conversation.id, projectPath, userMessage);
        const assistantMessage = {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: '',
            status: 'streaming',
            createdAt: new Date().toISOString(),
        };
        await this.conversationStore.appendMessage(conversation.id, projectPath, assistantMessage);
        const history = this.formatHistory(conversation.messages);
        const session = await this.agentRunner.spawn(projectPath, message, history);
        this.activeResponses.set(conversation.id, { stop: session.stop });
        const convId = conversation.id;
        const store = this.conversationStore;
        const activeMap = this.activeResponses;
        const persistentStream = (async function* () {
            let accumulated = '';
            try {
                for await (const chunk of session.stream) {
                    accumulated += chunk;
                    yield chunk;
                }
                await store.updateLastMessage(convId, projectPath, {
                    content: accumulated,
                    status: 'complete',
                });
            }
            catch (err) {
                await store.updateLastMessage(convId, projectPath, {
                    content: accumulated || 'An error occurred while generating the response.',
                    status: accumulated ? 'complete' : 'error',
                }).catch(() => { });
                throw err;
            }
            finally {
                activeMap.delete(convId);
            }
        })();
        return {
            conversationId: conversation.id,
            messageId: assistantMessage.id,
            stream: persistentStream,
            stop: () => {
                session.stop();
                store.updateLastMessage(convId, projectPath, { status: 'canceled' }).catch(() => { });
                activeMap.delete(convId);
            },
        };
    }
    async getConversation(conversationId, projectPath) {
        return this.conversationStore.get(conversationId, projectPath);
    }
    async listConversations(projectPath) {
        const convs = await this.conversationStore.list(projectPath);
        return convs.map(c => ({
            id: c.id,
            title: c.title,
            updatedAt: c.updatedAt,
            messageCount: c.messages.length,
        }));
    }
    async deleteConversation(conversationId, projectPath) {
        const active = this.activeResponses.get(conversationId);
        if (active) {
            active.stop();
            this.activeResponses.delete(conversationId);
        }
        return this.conversationStore.delete(conversationId, projectPath);
    }
    stopConversation(conversationId) {
        const active = this.activeResponses.get(conversationId);
        if (active) {
            active.stop();
            this.activeResponses.delete(conversationId);
            return true;
        }
        return false;
    }
    formatHistory(messages) {
        if (messages.length === 0)
            return '';
        const recent = messages.slice(-(MAX_HISTORY_EXCHANGES * 2));
        let result = '';
        for (const msg of recent) {
            const prefix = msg.role === 'user' ? 'User' : 'Assistant';
            const content = msg.content.length > MAX_MSG_CHARS
                ? msg.content.slice(0, MAX_MSG_CHARS) + '... [truncated]'
                : msg.content;
            result += `${prefix}: ${content}\n\n`;
            if (result.length > MAX_HISTORY_CHARS)
                break;
        }
        return result.trim();
    }
}
exports.ChatbotService = ChatbotService;
