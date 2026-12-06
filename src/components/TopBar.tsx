// The site menu: a sticky note in the paper's top-left corner, on every screen size.
// Opens a bigger sticky note with the places to go.
import { useEffect, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';

const LINKS = [
  { to: '/', label: "Today's newspaper", exact: true },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/account', label: 'Account' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
] as const;

export function TopBar() {
  const [open, setOpen] = useState(false);
  const path = useLocation({ select: (l) => l.pathname });
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open]);

  return (
    <nav aria-label="Site" className="font-sans text-[13px]">
      <button
        aria-expanded={open} aria-controls="site-menu" aria-label={open ? 'Close menu' : 'Menu'}
        onClick={() => setOpen((o) => !o)}
        className="note-menu absolute top-1.5 left-[var(--gutter)] z-40 cursor-pointer md:top-2.5"
      >
        <span aria-hidden className="note-menu-lines" data-open={open} />
      </button>
      {open && (
        <>
          <button aria-hidden tabIndex={-1} className="fixed inset-0 z-30 cursor-default bg-ink/10" onClick={() => setOpen(false)} />
          <ul id="site-menu" className="note-panel absolute top-12 left-[var(--gutter)] z-40 m-0 list-none p-0 md:top-14">
            {LINKS.map((l) => (
              <li key={l.to}>
                <Link to={l.to} activeOptions={{ exact: 'exact' in l }} className="block px-4 py-1.5 text-[24px] leading-tight text-[#2b2620] no-underline hover:text-press [&.active]:text-press [&.active]:underline [&.active]:decoration-2">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}
