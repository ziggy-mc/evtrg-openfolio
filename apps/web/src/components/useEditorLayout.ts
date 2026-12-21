import { useEffect, useRef, useState } from 'react';

// Keep this query in sync with editor-layout.css. Short desktop windows also need
// the compact workspace; width alone does not describe usable editing space.
export const compactEditorQuery = '(max-width: 1100px), (max-height: 600px)';

export function useEditorLayout() {
  const root = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(() => matchMedia(compactEditorQuery).matches);
  useEffect(() => {
    const query = matchMedia(compactEditorQuery);
    const update = () => {
      setCompact(query.matches);
      const viewport = window.visualViewport;
      const node = root.current;
      if (!node) return;
      node.style.setProperty('--editor-height', `${viewport?.height ?? innerHeight}px`);
      node.style.setProperty('--editor-width', `${viewport?.width ?? innerWidth}px`);
      node.style.setProperty('--editor-top', `${viewport?.offsetTop ?? 0}px`);
      node.style.setProperty('--editor-left', `${viewport?.offsetLeft ?? 0}px`);
    };
    update();
    query.addEventListener('change', update);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      query.removeEventListener('change', update);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);
  return { root, compact };
}
