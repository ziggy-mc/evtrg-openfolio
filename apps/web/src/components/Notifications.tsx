import { useEffect, useRef, useState, useCallback } from 'react';
import { X } from 'lucide-react';
export type Notice = {
  text: string;
  severity: 'success' | 'info' | 'warning' | 'error';
  id: number;
};
export function Notifications({ notice, dismiss }: { notice?: Notice; dismiss: () => void }) {
  const callback = useRef(dismiss);
  callback.current = dismiss;
  const exit = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [leaving, setLeaving] = useState(false);
  const close = useCallback(() => {
    setLeaving(true);
    exit.current = setTimeout(() => callback.current(), 180);
  }, []);
  useEffect(() => {
    setLeaving(false);
    clearTimeout(exit.current);
    if (!notice || notice.severity === 'error') return;
    const timer = setTimeout(close, { success: 3000, info: 4000, warning: 7000 }[notice.severity]);
    return () => {
      clearTimeout(timer);
      clearTimeout(exit.current);
    };
  }, [notice, close]);
  return notice ? (
    <div
      className={`notification notice-${notice.severity}${leaving ? ' notice-leaving' : ''}`}
      role={notice.severity === 'error' ? 'alert' : 'status'}
    >
      <span>
        <strong>{notice.severity}</strong> {notice.text}
      </span>
      <button aria-label="Dismiss notification" onClick={close}>
        <X size={16} />
      </button>
    </div>
  ) : null;
}
