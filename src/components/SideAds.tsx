// Desktop: a tall, narrow banner on each side of the paper, standing on the desk where there's room for one.
// 160×600 (a wide skyscraper), 120×600 when the desk is narrower, none on smaller screens or while a section is being played.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { configQuery } from '../lib/api';
import { AdSlot } from './AdSlot';

/** Each side of the paper (the paper is 440px; 24px margin on each side of the ad). */
const fits = (adW: number) => typeof window !== 'undefined' && (window.innerWidth - 460) / 2 >= adW + 48 && window.innerHeight >= 680;
const pick = () => (fits(160) ? { w: 160, h: 600 } : fits(120) ? { w: 120, h: 600 } : null);

export function SideAds() {
  const { data } = useQuery(configQuery);
  const on = !!data?.ads?.slots.rail || import.meta.env.DEV;
  // Chosen once the window settles; a new size remounts the ads (AdSense units can't be resized in place).
  const [size, setSize] = useState(pick);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onResize = () => { clearTimeout(t); t = setTimeout(() => setSize((s) => { const n = pick(); return n?.w === s?.w ? s : n; }), 300); };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); clearTimeout(t); };
  }, []);

  // The desk decor under the ads steps aside while they're up.
  const show = on && !!size;
  useEffect(() => {
    document.body.classList.toggle('has-rails', show);
    return () => document.body.classList.remove('has-rails');
  }, [show]);

  if (!show) return null;
  return (
    <>
      <AdSlot key={`l${size.w}`} placement="rail" size={size} className="ad-rail ad-rail-l" />
      <AdSlot key={`r${size.w}`} placement="rail" size={size} className="ad-rail ad-rail-r" />
    </>
  );
}
