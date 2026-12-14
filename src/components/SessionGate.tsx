'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from '@/app/hooks/useSession';
import Onboarding from './Onboarding';

interface SessionGateProps {
  children: React.ReactNode;
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export default function SessionGate({ children }: SessionGateProps) {
  const [mode, setMode] = useState<'unknown' | 'local' | 'relay'>('unknown');
  const { status, projectName } = useSession();

  useEffect(() => {
    const hostname = window.location.hostname;
    const isLocal = LOOPBACK.has(hostname) || hostname.endsWith('.localhost');
    setMode(isLocal ? 'local' : 'relay');
  }, []);

  // SSR and first client render: show children to match server output
  if (mode === 'unknown') return <>{children}</>;

  // Desktop app (localhost) — always show the app directly
  if (mode === 'local') return <>{children}</>;

  // Relay mode — gate on session status
  if (status === 'loading') {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-primary, #0a0a0a)',
        color: 'var(--fg-muted, #71717a)',
      }}>
        Connecting...
      </div>
    );
  }

  if (status === 'no-session' || status === 'disconnected') {
    return <Onboarding status={status} projectName={projectName} />;
  }

  return <>{children}</>;
}
