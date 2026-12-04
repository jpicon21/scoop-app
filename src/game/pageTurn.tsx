// The page turn, played only on a right answer.
// Snapshots the current page into a "leaf" made of chained vertical strips (each hangs off the
// previous one, so their rotations add up into a smooth bend), commits the React update underneath
// it, then turns the leaf over the spine like a book page:
//   - the free edge lifts first, the sheet arches across, then it lands spine-first with the edge trailing;
//   - each strip is lit by its angle (darker as it tilts away, a soft sheen along the curl);
//   - the back of the sheet shows the front's ink faintly mirrored, like real newsprint show-through;
//   - the turning edge casts a moving shadow onto the page underneath.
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
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const RAD = Math.PI / 180;
const INK = '38,28,14';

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

    const W = page.offsetWidth, H = page.offsetHeight;
    const N = W < 600 ? 12 : 18, w = W / N;
    const html = page.innerHTML;
    const leaf = document.createElement('div');
    leaf.className = 'leaf';
    // Purely visual copy of the page: keep it out of the accessibility tree and unfocusable.
    leaf.setAttribute('aria-hidden', 'true');
    leaf.inert = true;
    leaf.style.width = `${W}px`;
    leaf.style.height = `${H}px`;

    const strips: { s: HTMLElement; front: HTMLElement; back: HTMLElement; fs: HTMLElement; bs: HTMLElement }[] = [];
    let parent: HTMLElement = leaf;
    for (let i = 0; i < N; i++) {
      const s = document.createElement('div');
      s.className = 'strip';
      // +1px overlap hides hairline seams between strips while they bend.
      s.style.cssText = `width:${(w + 1).toFixed(2)}px;height:${H}px;left:${i ? w.toFixed(3) : 0}px`;

      const front = document.createElement('div');
      front.className = 'face front';
      const inner = document.createElement('div');
      inner.className = `${page.className} clone`;
      inner.style.cssText = `width:${W}px;height:${H}px;left:${(-i * w).toFixed(3)}px`;
      inner.innerHTML = html;
      const fs = document.createElement('i');
      fs.className = 'shade';
      front.append(inner, fs);
      if (i === N - 1) front.classList.add('edge');

      const back = document.createElement('div');
      back.className = 'face back grain';
      const ghost = document.createElement('div');
      ghost.className = 'ghost';
      const ghostInner = inner.cloneNode(true) as HTMLElement;
      ghost.append(ghostInner);
      const bs = document.createElement('i');
      bs.className = 'shade';
      back.append(ghost, bs);

      s.append(front, back);
      parent.append(s);
      parent = s;
      strips.push({ s, front, back, fs, bs });
    }
    leaf.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
    host.append(leaf);

    flushSync(update);

    const D = W < 600 ? 1000 : 1150, t0 = performance.now();
    const angles = new Array<number>(N);

    const frame = (t: number) => {
      const p = Math.min(1, (t - t0) / D);
      // Whole-sheet rotation about the spine, plus a bend that leads at the edge on the way up
      // and trails on the way down. The bend fades out at both ends so the sheet starts and lands flat.
      const base = -180 * easeInOut(p);
      const bend = -68 * Math.sin(2 * Math.PI * p) * Math.sin(Math.PI * p);
      for (let i = 0; i < N; i++) angles[i] = clamp(base + bend * Math.pow((i + 0.5) / N, 1.6), -180, 0);

      let prev = 0, x = 0, lift = 0;
      let fPrev: [number, number] | null = null, bPrev: number | null = null;
      for (let i = 0; i < N; i++) {
        const a = angles[i], o = strips[i];
        o.s.style.transform = `rotateY(${(a - prev).toFixed(3)}deg)`;
        const c = Math.cos(a * RAD), curl = Math.abs(a - prev);
        // Front: darker as it tilts away from the reader; a faint sheen where the paper curls.
        const fd = 0.42 * (1 - Math.max(0, c)), fl = Math.min(0.22, curl * 0.018);
        // Back: brightest lying flat, darker near vertical.
        const bd = 0.36 * (1 - Math.max(0, -c));
        const [pd, pl] = fPrev ?? [fd, fl];
        o.fs.style.background =
          `linear-gradient(90deg,rgba(255,252,244,${pl.toFixed(3)}),rgba(255,252,244,${fl.toFixed(3)})),` +
          `linear-gradient(90deg,rgba(${INK},${pd.toFixed(3)}),rgba(${INK},${fd.toFixed(3)}))`;
        o.bs.style.background = `linear-gradient(270deg,rgba(${INK},${(bPrev ?? bd).toFixed(3)}),rgba(${INK},${bd.toFixed(3)}))`;
        fPrev = [fd, fl]; bPrev = bd;
        x += w * c;
        lift += w * Math.sin(-a * RAD);
        prev = a;
      }

      // Shadow the lifted edge throws on the page underneath: a soft band just past the edge,
      // wider and lighter the higher the sheet is lifted.
      const strength = Math.sin(Math.PI * p);
      page.style.setProperty('--turn-x', `${Math.max(0, x).toFixed(1)}px`);
      page.style.setProperty('--turn-w', `${(24 + lift * 0.22).toFixed(1)}px`);
      page.style.setProperty('--cast', (0.34 * strength).toFixed(3));
      leaf.style.opacity = p > 0.9 ? ((1 - p) / 0.1).toFixed(3) : '1';

      if (p < 1) raf.current = requestAnimationFrame(frame);
      else { leaf.remove(); page.style.setProperty('--cast', '0'); }
    };
    raf.current = requestAnimationFrame(frame);
  }, [pageRef, hostRef]);

  return <PageTurnContext.Provider value={turn}>{children}</PageTurnContext.Provider>;
}
