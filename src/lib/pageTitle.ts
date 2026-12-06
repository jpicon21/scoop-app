import { useEffect } from 'react';
import { PAGES } from '../../shared/pages';

/** Sets the browser tab's title to the page's own (shared/pages.ts) while it's open, and back to the site's after. */
export function usePageTitle(path: keyof typeof PAGES | string) {
  useEffect(() => {
    const t = PAGES[path]?.title;
    if (!t) return;
    document.title = t;
    return () => { document.title = PAGES['/'].title; };
  }, [path]);
}
