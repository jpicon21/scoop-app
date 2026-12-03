// The curling page turn. Snapshots the current page into a 3D "leaf" of chained strips,
// commits the React update underneath it synchronously, then curls the leaf away.
// The leaf lives in a host node React never renders into, so it can be built imperatively.
import { createContext, useCallback, useContext, useRef, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';

type Turn = (update: () => void) => void;

const PageTurnContext = createContext<Turn | null>(null);

export function usePageTurn(): Turn {
  const t = useContext(PageTurnContext);
  if (!t) throw new Error('usePageTurn must be used inside <PageTurnProvider>');
  return t;
}

const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export function PageTurnProvider({ pageRef, hostRef, children }: {
  pageRef: RefObject<HTMLElement | null>;
  hostRef: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const raf = useRef(0);

  const turn = useCallback<Turn>((update) => {
    const page = pageRef.current, host = hostRef.current;
    if (!page || !host || prefersReducedMotion()) { update(); return; }

    cancelAnimationFrame(raf.current);
    host.replaceChildren();

    const W = page.offsetWidth, H = page.offsetHeight, N = W < 600 ? 14 : 24, w = W / N;
    const html = page.innerHTML;
    const leaf = document.createElement('div');
    leaf.className = 'leaf';
    leaf.style.width = `${W}px`;
    leaf.style.height = `${H}px`;

    const strips: { s: HTMLElement; fs: HTMLElement; bs: HTMLElement; f: HTMLElement; bk: HTMLElement }[] = [];
    let parent: HTMLElement = leaf;
    for (let i = 0; i < N; i++) {
      const s = document.createElement('div');
      s.className = 'strip';
      s.style.cssText = `width:${(w + 0.8).toFixed(2)}px;height:${H}px;left:${i ? w.toFixed(3) : 0}px`;
      const f = document.createElement('div');
      f.className = 'face front';
      const inner = document.createElement('div');
      inner.className = `${page.className} clone`;
      inner.style.cssText = `width:${W}px;height:${H}px;left:${(-i * w).toFixed(3)}px`;
      inner.innerHTML = html;
      const fs = document.createElement('i');
      fs.className = 'shade';
      f.append(inner, fs);
      const bk = document.createElement('div');
      bk.className = 'face back grain';
      const bs = document.createElement('i');
      bs.className = 'shade';
      bk.append(bs);
      s.append(f, bk);
      parent.append(s);
      parent = s; // each strip hangs off the previous one so rotations accumulate into a curl
      strips.push({ s, fs, bs, f, bk });
    }
    leaf.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    host.append(leaf);

    flushSync(update);

    // Strips further from the spine bend more, which is what makes it curl rather than flip.
    const wts: number[] = [];
    let sum = 0;
    for (let i = 1; i < N; i++) { const v = Math.pow(i / N, 1.5); wts.push(v); sum += v; }
    const D = W < 600 ? 850 : 1000, t0 = performance.now();

    const frame = (t: number) => {
      const p = Math.min(1, (t - t0) / D);
      const edge = -180 * easeInOutCubic(Math.min(1, p * 1.25));
      const spine = -180 * easeInOutCubic(Math.max(0, (p - 0.2) / 0.8));
      const fade = p > 0.88 ? (1 - p) / 0.12 : 1;
      let acc = 0, pf: string | null = null, pb: string | null = null;
      strips.forEach((o, i) => {
        const r = i === 0 ? spine : ((edge - spine) * wts[i - 1]) / sum;
        acc += r;
        o.s.style.transform = `rotateY(${r.toFixed(2)}deg)`;
        const c = Math.cos((acc * Math.PI) / 180);
        const fo = ((1 - Math.max(0, c)) * 0.6).toFixed(3), bo = ((1 - Math.max(0, -c)) * 0.45).toFixed(3);
        o.fs.style.background = `linear-gradient(90deg,rgba(43,33,17,${pf ?? fo}),rgba(43,33,17,${fo}))`;
        o.bs.style.background = `linear-gradient(270deg,rgba(43,33,17,${pb ?? bo}),rgba(43,33,17,${bo}))`;
        pf = fo; pb = bo;
        if (fade < 1) o.f.style.opacity = o.bk.style.opacity = fade.toFixed(3);
      });
      page.style.setProperty('--cast', (Math.sin(Math.PI * Math.min(1, p * 1.1)) * 0.38).toFixed(3));
      if (p < 1) raf.current = requestAnimationFrame(frame);
      else { leaf.remove(); page.style.setProperty('--cast', '0'); }
    };
    raf.current = requestAnimationFrame(frame);
  }, [pageRef, hostRef]);

  return <PageTurnContext.Provider value={turn}>{children}</PageTurnContext.Provider>;
}
