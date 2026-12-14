'use client';

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { Terminal as TerminalIcon, Trash2 } from 'lucide-react';
import { api } from '@/lib/apiClient';

export interface AgentConsoleHandle {
  write: (data: string) => void;
  clear: () => void;
  focus: () => void;
}

type AgentConsoleProps = {
  active: boolean;
  running?: boolean;
  onInput?: (data: string) => void;
  onResize?: (cols: number, rows: number) => void;
};

type PendingImage = { fileName: string; path: string };

export const AgentConsole = forwardRef<AgentConsoleHandle, AgentConsoleProps>(
  ({ active, running = false, onInput, onResize }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const xtermRef = useRef<XTerm | null>(null);
    const fitRef = useRef<FitAddon | null>(null);
    const inputFieldRef = useRef<HTMLInputElement>(null);
    const evidenceCountRef = useRef(0);

    const [inputText, setInputText] = useState('');
    const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);

    const onInputRef = useRef(onInput);
    const onResizeRef = useRef(onResize);
    onInputRef.current = onInput;
    onResizeRef.current = onResize;

    const uploadEvidence = useCallback(async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      try {
        const res = await api.fetch('/api/evidence', { method: 'POST', body: formData });
        const data = await res.json();
        if (data.error) {
          xtermRef.current?.write(`\r\n\x1b[31m✗ Upload failed: ${data.error}\x1b[0m\r\n`);
          return;
        }
        evidenceCountRef.current += 1;
        setPendingImages((prev) => [...prev, { fileName: data.fileName, path: data.path }]);
        inputFieldRef.current?.focus();
      } catch (err: any) {
        xtermRef.current?.write(`\r\n\x1b[31m✗ Upload error: ${err.message}\x1b[0m\r\n`);
      }
    }, []);

    const handleFiles = useCallback(
      (files: FileList | File[]) => {
        for (const file of Array.from(files)) {
          if (
            file.type.startsWith('image/') ||
            file.name.endsWith('.md') ||
            file.name.endsWith('.txt')
          ) {
            uploadEvidence(file);
          }
        }
      },
      [uploadEvidence]
    );

    const sendMessage = useCallback(() => {
      const hasText = inputText.trim().length > 0;
      const hasImages = pendingImages.length > 0;
      if (!hasText && !hasImages) return;

      // Echo what was sent to the terminal output
      const echoLines: string[] = [];
      for (const img of pendingImages) {
        echoLines.push(`\x1b[36m[Image: ${img.fileName}]\x1b[0m`);
      }
      if (hasText) echoLines.push(`\x1b[37m${inputText.trim()}\x1b[0m`);
      xtermRef.current?.write(`\r\n\x1b[32m❯\x1b[0m ${echoLines.join(' ')}\r\n`);

      // Send as a single message so reply-mode gets the full text before \n
      const parts: string[] = [];
      for (const img of pendingImages) {
        parts.push(`[Evidence attached: ${img.path}]`);
      }
      if (hasText) parts.push(inputText.trim());
      onInputRef.current?.(parts.join(' ') + '\n');

      setInputText('');
      setPendingImages([]);
    }, [inputText, pendingImages]);

    const removeImage = useCallback((idx: number) => {
      setPendingImages((prev) => prev.filter((_, i) => i !== idx));
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        write: (data: string) => xtermRef.current?.write(data),
        clear: () => xtermRef.current?.clear(),
        focus: () => inputFieldRef.current?.focus(),
      }),
      []
    );

    useEffect(() => {
      if (!containerRef.current) return;

      const term = new XTerm({
        cursorBlink: false,
        disableStdin: true,
        theme: {
          background: '#000000',
          foreground: '#a1a1aa',
          cursor: '#000000',
          selectionBackground: '#27272a',
        },
        fontFamily: 'Menlo, Monaco, Consolas, "Courier New", monospace',
        fontSize: 11,
      });

      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(containerRef.current);
      try {
        fit.fit();
      } catch {
        // container may not be laid out yet
      }

      xtermRef.current = term;
      fitRef.current = fit;

      const dataDisposable = term.onData((data) => onInputRef.current?.(data));
      const resizeDisposable = term.onResize(({ cols, rows }) =>
        onResizeRef.current?.(cols, rows)
      );
      onResizeRef.current?.(term.cols, term.rows);

      const resizeObserver = new ResizeObserver(() => {
        try {
          fit.fit();
        } catch {
          // ignore when hidden
        }
      });
      resizeObserver.observe(containerRef.current);

      return () => {
        resizeObserver.disconnect();
        dataDisposable.dispose();
        resizeDisposable.dispose();
        term.dispose();
        xtermRef.current = null;
        fitRef.current = null;
      };
    }, []);

    useEffect(() => {
      if (!active) return;
      const id = requestAnimationFrame(() => {
        try {
          fitRef.current?.fit();
        } catch {
          // ignore
        }
        inputFieldRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }, [active]);

    return (
      <div className="flex flex-col h-full bg-black border-t border-zinc-800">
        {/* Header */}
        <div className="flex justify-between items-center px-4 py-2 border-b border-zinc-900 bg-zinc-950 shrink-0">
          <div className="flex items-center gap-2">
            <TerminalIcon size={14} className="text-zinc-500" />
            <span className="font-mono text-xs font-semibold tracking-wider text-zinc-400">
              CONSOLE OUTPUT
            </span>
            {running && (
              <span className="inline-block w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
            )}
          </div>
          <button
            onClick={() => xtermRef.current?.clear()}
            title="Clear console"
            className="p-1 hover:bg-zinc-800 rounded transition text-zinc-500 hover:text-zinc-300"
          >
            <Trash2 size={14} />
          </button>
        </div>

        {/* Terminal output (read-only) */}
        <div
          ref={containerRef}
          className="flex-1 w-full min-h-0 p-2 overflow-hidden"
        />

        {/* Input bar — Claude Code style */}
        <div
          className="shrink-0 border-t border-zinc-800"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
          }}
          onPaste={(e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            const imageFiles: File[] = [];
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) imageFiles.push(file);
              }
            }
            if (imageFiles.length > 0) {
              e.preventDefault();
              handleFiles(imageFiles);
            }
          }}
        >
          <div
            className="flex items-center gap-2 px-3 py-2 bg-black min-h-[40px] cursor-text"
            onClick={() => inputFieldRef.current?.focus()}
          >
            <span className="text-zinc-500 font-mono text-sm font-bold shrink-0 select-none">
              ❯
            </span>
            <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
              {pendingImages.map((img, i) => (
                <span
                  key={`${img.fileName}-${i}`}
                  className="inline-flex items-center gap-1 text-cyan-400 font-mono text-xs bg-zinc-900 border border-zinc-700 px-1.5 py-0.5 rounded select-none"
                >
                  [Image #{i + 1}: {img.fileName}]
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removeImage(i);
                    }}
                    className="text-zinc-500 hover:text-zinc-300 ml-0.5"
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                ref={inputFieldRef}
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                  if (
                    e.key === 'Backspace' &&
                    inputText === '' &&
                    pendingImages.length > 0
                  ) {
                    removeImage(pendingImages.length - 1);
                  }
                }}
                placeholder={
                  pendingImages.length > 0
                    ? 'Add a message and press Enter...'
                    : 'Type a message...'
                }
                className="flex-1 min-w-[120px] bg-transparent text-zinc-200 font-mono text-sm outline-none placeholder:text-zinc-600 caret-zinc-300"
                spellCheck={false}
                autoComplete="off"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }
);

AgentConsole.displayName = 'AgentConsole';

export default AgentConsole;
