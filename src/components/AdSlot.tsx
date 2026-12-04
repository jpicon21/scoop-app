// A Google AdSense banner. Shows nothing until the Worker has AdSense set up (ADSENSE_CLIENT and the
// placement's ad unit id in wrangler.jsonc). Google's script loads only once a slot is close to the screen,
// and it brings Google's consent message for visitors who need one (set up under "Privacy & messaging" in AdSense).
// In local dev with no AdSense set up, a dashed placeholder shows where the ad will go.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { configQuery, type AdPlacement } from '../lib/api';

/** Large mobile banner: fits the 440px paper, and the box is the same size before and after the ad loads. */
const BANNER = { w: 320, h: 100 };
/** Mobile banner, for a slot that's always on screen and shouldn't take much of it (the front page's, under the masthead). */
export const SMALL_BANNER = { w: 320, h: 50 };

declare global { interface Window { adsbygoogle?: unknown[] } }

let scriptAdded = false;
function loadScript(client: string) {
  if (scriptAdded) return;
  scriptAdded = true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(s);
}

export function AdSlot({ placement, size = BANNER, className = '' }: { placement: AdPlacement; size?: { w: number; h: number }; className?: string }) {
  const { w: W, h: H } = size;
  const { data } = useQuery(configQuery);
  const client = data?.ads?.client, slot = data?.ads?.slots[placement];
  const box = useRef<HTMLDivElement>(null);
  const ins = useRef<HTMLModElement>(null);
  const [near, setNear] = useState(false);

  // Wait until the slot is about to scroll into view.
  useEffect(() => {
    if (!client || !slot || near || !box.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '200px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, [client, slot, near]);

  // Then load Google's script (once per page) and fill this slot (once per mount).
  useEffect(() => {
    if (!near || !client || !ins.current || ins.current.dataset.filled) return;
    ins.current.dataset.filled = '1';
    loadScript(client);
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* blocked or not ready: the box stays empty */ }
  }, [near, client]);

  if (!client || !slot) {
    if (!import.meta.env.DEV) return null;
    return (
      <div className={`ad-slot ${className}`}>
        <span className="ad-label">Advertisement</span>
        <div className="mx-auto grid place-items-center border border-dashed border-mute font-sans text-[11px] text-mute" style={{ width: W, height: H }}>
          Ad · {placement} ({W}×{H})
        </div>
      </div>
    );
  }

  return (
    <div ref={box} className={`ad-slot ${className}`}>
      <span className="ad-label">Advertisement</span>
      <ins ref={ins} className="adsbygoogle mx-auto" style={{ display: 'block', width: W, height: H }} data-ad-client={client} data-ad-slot={slot} />
    </div>
  );
}
