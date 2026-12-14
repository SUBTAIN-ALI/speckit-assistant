'use client';

import { useState, useEffect, useCallback } from 'react';

export type SessionStatus = 'loading' | 'no-session' | 'connected' | 'disconnected';

interface SessionState {
  status: SessionStatus;
  sessionId: string | null;
  projectName: string | null;
}

const LS_SESSION_KEY = 'sr-session';
const LS_PROJECT_KEY = 'sr-project';

function getCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function useSession() {
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    sessionId: null,
    projectName: null,
  });

  const checkSession = useCallback(async () => {
    const cookieSession = getCookie('sr-session');
    const lsSession = typeof window !== 'undefined' ? localStorage.getItem(LS_SESSION_KEY) : null;
    const sessionId = cookieSession || lsSession;

    if (!sessionId) {
      setState({ status: 'no-session', sessionId: null, projectName: null });
      return;
    }

    if (cookieSession && typeof window !== 'undefined') {
      localStorage.setItem(LS_SESSION_KEY, cookieSession);
    }

    try {
      const res = await fetch('/api/session');
      const data = await res.json();

      if (data.status === 'connected') {
        setState({
          status: 'connected',
          sessionId,
          projectName: localStorage.getItem(LS_PROJECT_KEY),
        });
      } else {
        setState({
          status: 'disconnected',
          sessionId,
          projectName: localStorage.getItem(LS_PROJECT_KEY),
        });
      }
    } catch {
      setState({
        status: 'disconnected',
        sessionId,
        projectName: localStorage.getItem(LS_PROJECT_KEY),
      });
    }
  }, []);

  const saveProjectName = useCallback((name: string) => {
    localStorage.setItem(LS_PROJECT_KEY, name);
    setState((prev) => ({ ...prev, projectName: name }));
  }, []);

  useEffect(() => {
    checkSession();
    const interval = setInterval(checkSession, 10_000);
    return () => clearInterval(interval);
  }, [checkSession]);

  return { ...state, checkSession, saveProjectName };
}
