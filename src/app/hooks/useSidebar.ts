import { useState, useEffect, useRef } from 'react';
import { useMediaQuery } from './useMediaQuery';

export function useSidebar() {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const isWide = useMediaQuery('(min-width: 1024px)');
  const manualRef = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('isSidebarCollapsed');
      if (saved === 'true') {
        setIsSidebarCollapsed(true);
      }
    }
  }, []);

  useEffect(() => {
    if (!isWide) {
      setIsSidebarCollapsed(true);
    } else if (!manualRef.current) {
      const saved = localStorage.getItem('isSidebarCollapsed');
      setIsSidebarCollapsed(saved === 'true');
    }
  }, [isWide]);

  const handleToggleSidebar = () => {
    manualRef.current = true;
    setIsSidebarCollapsed(prev => {
      const nextVal = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('isSidebarCollapsed', String(nextVal));
      }
      return nextVal;
    });
  };

  return { isSidebarCollapsed, handleToggleSidebar } as const;
}
