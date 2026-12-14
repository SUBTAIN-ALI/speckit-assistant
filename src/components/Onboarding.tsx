'use client';

import React from 'react';

interface OnboardingProps {
  status: 'no-session' | 'disconnected';
  projectName: string | null;
}

const s = {
  root: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '2rem',
    background: '#0a0a0a',
    color: '#e4e4e7',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  } as React.CSSProperties,
  card: {
    maxWidth: 560,
    width: '100%',
    textAlign: 'center' as const,
  } as React.CSSProperties,
  welcome: {
    maxWidth: 560,
    width: '100%',
    textAlign: 'left' as const,
  } as React.CSSProperties,
  icon: { fontSize: '3rem', marginBottom: '1rem' },
  logo: { display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' } as React.CSSProperties,
  logoIcon: { fontSize: '2.5rem' },
  logoH1: { fontSize: '1.75rem', fontWeight: 700, margin: 0, color: '#e4e4e7' },
  tagline: { color: '#71717a', marginBottom: '2rem', lineHeight: 1.6 },
  h1: { fontSize: '1.5rem', fontWeight: 600, margin: '0 0 1rem 0', color: '#e4e4e7' },
  h2: { fontSize: '1.1rem', fontWeight: 600, margin: '2rem 0 1rem 0', color: '#e4e4e7' },
  h3: { fontSize: '0.95rem', fontWeight: 600, margin: '0 0 0.5rem 0', color: '#e4e4e7' },
  p: { lineHeight: 1.6, color: '#a1a1aa', margin: '0 0 0.5rem 0' },
  project: { color: '#e4e4e7', lineHeight: 1.6 },
  code: {
    background: '#18181b',
    border: '1px solid #27272a',
    borderRadius: 8,
    padding: '0.75rem 1rem',
    margin: '0.75rem 0',
    fontFamily: "'SF Mono', 'Fira Code', 'Consolas', monospace",
    fontSize: '0.875rem',
    color: '#60a5fa',
  } as React.CSSProperties,
  hint: { fontSize: '0.85rem', color: '#71717a', lineHeight: 1.6 },
  steps: { display: 'flex', flexDirection: 'column' as const, gap: '1.25rem' },
  step: { display: 'flex', gap: '1rem', alignItems: 'flex-start' } as React.CSSProperties,
  stepNum: {
    flexShrink: 0,
    width: 28,
    height: 28,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '50%',
    background: '#60a5fa',
    color: '#0a0a0a',
    fontWeight: 700,
    fontSize: '0.85rem',
  } as React.CSSProperties,
  divider: { marginTop: '2rem', paddingTop: '1.5rem', borderTop: '1px solid #27272a' },
  npx: { marginTop: '2rem', paddingTop: '1.5rem', borderTop: '1px solid #27272a', textAlign: 'center' as const },
  npxP: { fontSize: '0.85rem', color: '#71717a' },
};

export default function Onboarding({ status, projectName }: OnboardingProps) {
  const hostOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const hostFlag = hostOrigin ? ` --host ${hostOrigin}` : '';
  const connectCmd = `specrabbit connect${hostFlag}`;
  const npxCmd = `npx specrabbit connect${hostFlag}`;

  if (status === 'disconnected') {
    return (
      <div style={s.root}>
        <div style={s.card}>
          <div style={s.icon}>🔌</div>
          <h1 style={s.h1}>Agent Disconnected</h1>
          {projectName && (
            <p style={s.project}>Last project: <strong>{projectName}</strong></p>
          )}
          <p style={s.p}>Your local Spec Rabbit agent is not connected. Run this command in your project directory to reconnect:</p>
          <div style={s.code}>
            <code>{npxCmd}</code>
          </div>
          <p style={s.hint}>
            The browser will reconnect automatically once the agent is running.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={s.root}>
      <div style={s.welcome}>
        <div style={s.logo}>
          <span style={s.logoIcon}>🐇</span>
          <h1 style={s.logoH1}>Spec Rabbit</h1>
        </div>
        <p style={s.tagline}>Spec-Driven Development for your codebase</p>

        <div style={s.steps}>
          <h2 style={s.h2}>Get Started</h2>

          <div style={s.step}>
            <div style={s.stepNum}>1</div>
            <div>
              <h3 style={s.h3}>Install the CLI</h3>
              <div style={s.code}>
                <code>npm install -g specrabbit</code>
              </div>
            </div>
          </div>

          <div style={s.step}>
            <div style={s.stepNum}>2</div>
            <div>
              <h3 style={s.h3}>Connect your project</h3>
              <div style={s.code}>
                <code style={{ whiteSpace: 'pre-wrap' }}>{`cd ~/your-project\n${connectCmd}`}</code>
              </div>
            </div>
          </div>

          <div style={s.step}>
            <div style={s.stepNum}>3</div>
            <div>
              <h3 style={s.h3}>Start building</h3>
              <p style={s.p}>Your browser opens automatically. Use the full Spec Rabbit workflow — phases, terminal, editor, AI agents — right here.</p>
            </div>
          </div>
        </div>

        <div style={s.divider}>
          <h2 style={s.h2}>What is Spec-Driven Development?</h2>
          <p style={s.p}>SDD enforces a structured workflow: constitution → specification → planning → implementation, with automated persona reviews at each gate. Your code stays on your machine. Your AI keys stay on your machine. We just give you the UI.</p>
        </div>

        <div style={s.npx}>
          <p style={s.npxP}>Or skip the global install:</p>
          <div style={s.code}>
            <code>{npxCmd}</code>
          </div>
        </div>
      </div>
    </div>
  );
}
