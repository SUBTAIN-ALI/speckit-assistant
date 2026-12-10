'use client';

import { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';

/**
 * Small connection indicator dot shown in the UI header.
 * Green = agent connected, Red = disconnected, Gray = checking.
 */
export function AgentStatus() {
  const [status, setStatus] = useState<'connected' | 'disconnected' | 'checking'>('checking');

  useEffect(() => {
    let mounted = true;

    async function check() {
      try {
        const res = await api.fetch('/api/bridge/status');
        const data = await res.json();
        if (mounted) {
          setStatus(data.agents?.length > 0 ? 'connected' : 'disconnected');
        }
      } catch {
        if (mounted) setStatus('disconnected');
      }
    }

    check();
    const interval = setInterval(check, 10_000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const colors = {
    connected: 'bg-green-500',
    disconnected: 'bg-red-500',
    checking: 'bg-gray-400',
  };

  const labels = {
    connected: 'Agent connected',
    disconnected: 'No agent connected',
    checking: 'Checking agent...',
  };

  return (
    <div className="flex items-center gap-1.5" title={labels[status]}>
      <span className={`inline-block h-2 w-2 rounded-full ${colors[status]}`} />
      <span className="text-xs text-zinc-500">{labels[status]}</span>
    </div>
  );
}
