import { useEffect, useRef, useState } from 'react';

type Listener = (msg: string) => void;
let listener: Listener | null = null;

export function toast(msg: string): void {
  listener?.(msg);
}

export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    listener = (m) => {
      setMsg(m);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setMsg(null), 2400);
    };
    return () => {
      listener = null;
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  return (
    <div className={`toast ${msg ? 'show' : ''}`} role="status" aria-live="polite">
      {msg ?? ''}
    </div>
  );
}
