import { useCallback, useLayoutEffect, useState } from 'react';

/**
 * Live width/height of an element (for SVG charts that draw in pixels). The ref can go on an element that
 * only shows up later (e.g. a chart that waits for enough players): measuring starts once it's there.
 */
export function useSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const ref = useCallback((node: T | null) => setEl(node), []);
  const [size, setSize] = useState({ W: 0, H: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setSize({ W: el.clientWidth, H: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [el]);
  return [ref, size] as const;
}
