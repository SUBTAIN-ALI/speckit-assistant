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
exports.FSDocumentExtractor = void 0;
const fs = __importStar(require("fs/promises"));
const path = __importStar(require("path"));
const FORMAT_MAP = {
    '.pdf': 'pdf',
    '.docx': 'docx',
    '.md': 'md',
    '.txt': 'txt',
    '.markdown': 'md',
    '.text': 'txt',
};
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
class FSDocumentExtractor {
    detectFormat(filename) {
        const ext = path.extname(filename).toLowerCase();
        return FORMAT_MAP[ext] ?? null;
    }
    async extract(filePath, format) {
        const stat = await fs.stat(filePath);
        if (stat.size > MAX_FILE_SIZE) {
            throw new Error(`File exceeds 10MB limit (${(stat.size / 1024 / 1024).toFixed(1)}MB)`);
        }
        switch (format) {
            case 'md':
            case 'txt':
                return fs.readFile(filePath, 'utf-8');
            case 'docx':
                return this.extractDocx(filePath);
            case 'pdf':
                return this.extractPdf(filePath);
        }
    }
    async extractDocx(filePath) {
        const { OfficeDocumentReader } = await Promise.resolve().then(() => __importStar(require('../../adapters/secondary/docs/OfficeDocumentReader')));
        const reader = new OfficeDocumentReader();
        const data = await fs.readFile(filePath);
        const filename = path.basename(filePath);
        const result = await reader.read({ filename, data });
        return result.text;
    }
    async extractPdf(filePath) {
        try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const pdfParse = (await Promise.resolve(`${'pdf-parse'}`).then(s => __importStar(require(s)))).default;
            const buffer = await fs.readFile(filePath);
            const data = await pdfParse(buffer);
            return data.text;
        }
        catch (err) {
            if (err.code === 'MODULE_NOT_FOUND') {
                throw new Error('PDF extraction requires the pdf-parse package. Install it with: npm install pdf-parse');
            }
            throw new Error(`Failed to extract PDF: ${err.message}`);
        }
    }
}
exports.FSDocumentExtractor = FSDocumentExtractor;
