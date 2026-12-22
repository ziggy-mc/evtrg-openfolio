import { useEffect, useRef, type ReactNode } from 'react';
export function ActionMenu({
  label,
  trigger,
  children,
  className = '',
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pointerInside = useRef(false);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      pointerInside.current = !!ref.current?.contains(event.target as Node);
      if (!pointerInside.current) ref.current?.removeAttribute('open');
    };
    const finish = () => {
      pointerInside.current = false;
    };
    // Safari can blur the disclosure to the page before a tapped button receives
    // its click. Capture the gesture first and keep the item mounted until click
    // or cancellation. Keyboard focus changes still dismiss the menu normally.
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('click', finish, true);
    document.addEventListener('pointercancel', finish, true);
    document.addEventListener('keydown', finish, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('click', finish, true);
      document.removeEventListener('pointercancel', finish, true);
      document.removeEventListener('keydown', finish, true);
    };
  }, []);
  return (
    <details
      ref={ref}
      className={`action-menu ${className}`}
      onBlur={(event) => {
        if (pointerInside.current) return;
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node))
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        const node = ref.current;
        if (!node) return;
        const items = [
          ...node.querySelectorAll<HTMLElement>(
            '[role="menuitem"]:not(:disabled):not([aria-disabled="true"])',
          ),
        ];
        if (event.key === 'Escape') {
          event.preventDefault();
          node.open = false;
          node.querySelector('summary')?.focus();
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          node.open = true;
          const current = items.indexOf(document.activeElement as HTMLElement);
          const index =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? items.length - 1
                : event.key === 'ArrowDown'
                  ? (current + 1) % items.length
                  : current < 0
                    ? items.length - 1
                    : (current - 1 + items.length) % items.length;
          items[index]?.focus();
        }
      }}
    >
      <summary aria-label={label} aria-haspopup="menu">
        {trigger}
      </summary>
      <div
        role="menu"
        aria-label={label}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('[role="menuitem"]') && ref.current)
            ref.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}
