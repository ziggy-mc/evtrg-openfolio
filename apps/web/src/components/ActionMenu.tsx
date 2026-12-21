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
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) ref.current?.removeAttribute('open');
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  return (
    <details
      ref={ref}
      className={`action-menu ${className}`}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node))
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        const node = ref.current;
        if (!node) return;
        const items = [...node.querySelectorAll<HTMLElement>('[role="menuitem"]')];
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
