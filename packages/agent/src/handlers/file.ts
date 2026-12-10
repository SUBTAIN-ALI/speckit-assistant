import * as fs from "fs";
import * as path from "path";
import type { HandlerResult } from "../dispatcher";

export async function handleFile(
  workspacePath: string,
  method: string,
  body: unknown,
  query?: Record<string, string>,
): Promise<HandlerResult> {
  if (method === "GET") {
    const filePath = query?.path;
    if (!filePath) {
      return { status: 400, body: { error: "Path is required" } };
    }
    try {
      const fullPath = path.resolve(workspacePath, filePath);
      const content = fs.readFileSync(fullPath, "utf-8");
      return { status: 200, body: { path: filePath, content } };
    } catch (err: any) {
      return { status: 500, body: { error: err.message } };
    }
  }

  if (method === "POST") {
    const { path: filePath, content } = body as {
      path?: string;
      content?: string;
    };
    if (!filePath || content === undefined) {
      return {
        status: 400,
        body: { error: "Path and content are required" },
      };
    }
    try {
      const fullPath = path.resolve(workspacePath, filePath);
      const dir = path.dirname(fullPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(fullPath, content, "utf-8");
      return { status: 200, body: { success: true } };
    } catch (err: any) {
      return { status: 500, body: { error: err.message } };
    }
  }

  return { status: 405, body: { error: "Method not allowed" } };
}
