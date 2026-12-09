import { NextResponse } from 'next/server';
import * as fs from 'fs';
import * as path from 'path';
import { getWorkspacePath } from '../../../adapters/primary/api/utils';

const EVIDENCE_DIR = '.specify/.runtime/evidence';
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.md', '.txt']);

function evidenceDir(workspacePath: string): string {
  return path.join(workspacePath, EVIDENCE_DIR);
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large (max 10 MB)' }, { status: 400 });
    }

    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        { error: `Unsupported file type: ${ext}. Allowed: ${[...ALLOWED_EXTENSIONS].join(', ')}` },
        { status: 400 }
      );
    }

    const workspacePath = getWorkspacePath();
    const dir = evidenceDir(workspacePath);
    fs.mkdirSync(dir, { recursive: true });

    // Deduplicate filenames with a numeric suffix
    const baseName = path.basename(file.name, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    let fileName = `${baseName}${ext}`;
    let counter = 1;
    while (fs.existsSync(path.join(dir, fileName))) {
      fileName = `${baseName}-${counter}${ext}`;
      counter++;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const filePath = path.join(dir, fileName);
    fs.writeFileSync(filePath, buffer);

    const relativePath = `${EVIDENCE_DIR}/${fileName}`;
    return NextResponse.json({ path: relativePath, fileName });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function GET() {
  try {
    const workspacePath = getWorkspacePath();
    const dir = evidenceDir(workspacePath);
    if (!fs.existsSync(dir)) {
      return NextResponse.json({ files: [] });
    }
    const files = fs.readdirSync(dir).filter(f => {
      const ext = path.extname(f).toLowerCase();
      return ALLOWED_EXTENSIONS.has(ext);
    });
    return NextResponse.json({ files, dir: EVIDENCE_DIR });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const workspacePath = getWorkspacePath();
    const dir = evidenceDir(workspacePath);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    return NextResponse.json({ cleared: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
