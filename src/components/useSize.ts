import { useLayoutEffect, useRef, useState } from 'react';

/** Live width/height of an element (for SVG charts that draw in pixels). */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ W: 0, H: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setSize({ W: el.clientWidth, H: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}
