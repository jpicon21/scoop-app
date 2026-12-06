// Each public page served with its own title, description and canonical link (shared/pages.ts), for search engines,
// ad reviewers and link previews, which read the page without running the app.
import type { Env } from './http';
import { PAGES } from '../shared/pages';

export async function sitePage(req: Request, env: Env, path: string): Promise<Response> {
  const page = await env.ASSETS.fetch(req), meta = PAGES[path];
  if (!meta || !(page.headers.get('content-type') || '').includes('text/html')) return page;
  const site = env.SITE_URL?.replace(/\/$/, '') || new URL(req.url).origin, url = `${site}${path === '/' ? '/' : path}`;
  const og: Record<string, string> = { 'og:title': meta.title, 'og:description': meta.description, 'og:url': url };
  return new HTMLRewriter()
    .on('meta[property]', { element(e) { const v = og[e.getAttribute('property') ?? '']; if (v) e.setAttribute('content', v); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', meta.description); } })
    .on('title', { element(e) { e.setInnerContent(meta.title); } })
    .on('head', { element(e) { e.append(`<link rel="canonical" href="${url}">`, { html: true }); } })
    .transform(page);
}
