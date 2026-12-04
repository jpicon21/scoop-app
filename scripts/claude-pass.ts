// The nightly job's Claude pass, run as one Message Batch (half price):
//   1. Sort titles Wikidata couldn't place: the most-read items with no category get one from Claude
//      (or "none"), remembered so each is asked once.
//   2. Nicknames for the top answers: what players actually type ("MJ", "Taylor", "GoT", common
//      misspellings), remembered per item.
// The job waits up to `waitMinutes` for the batch. If it isn't done, the batch id is kept in the cache
// and its results are picked up the next night. A failure here never stops the edition.
//
// Credentials: the SDK reads them from the environment. In GitHub Actions that's identity federation
// (ANTHROPIC_FEDERATION_RULE_ID, ANTHROPIC_ORGANIZATION_ID, ANTHROPIC_IDENTITY_TOKEN_FILE, ...), with
// the GitHub token kept fresh here; locally, `ant auth login`.
import Anthropic from '@anthropic-ai/sdk';
import { writeFileSync } from 'node:fs';

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
/** Titles sent for sorting per night, most-read first. */
const CLASSIFY_PER_NIGHT = 1500;
/** Top answers per category that get nicknames. */
const NICK_TOP = 200;
/** Items per request. */
const CHUNK = 100;

type Cat = 'film' | 'tv' | 'actor' | 'music' | 'sport' | 'tech' | 'pol' | 'biz';
const CATS: Cat[] = ['film', 'tv', 'actor', 'music', 'sport', 'tech', 'pol', 'biz'];

/**
 * A cached item (see nightly.ts). `c`: Wikidata's category ('' none, '!' grim); `x`: Claude's, for items
 * Wikidata left without one; `m`: day Claude sorted it; `k`: Claude's nicknames.
 */
export interface Ent { c: string; x?: string; l?: string; a?: string[]; d: number; m?: number; k?: string[] }
/** An item's category: Wikidata's, else Claude's ('' none, '!' grim). */
export const catOf = (e: Ent | undefined) => (e ? e.c || e.x || '' : '');
export interface PassCache { ents: Record<string, Ent>; pending?: Pending }
interface Pending { id: string; chunks: Record<string, string[]>; submitted: number }

export interface PassInput {
  /** Items with no category, most-read first, with the title to show Claude. */
  unplaced: { q: string; title: string }[];
  /** Each category's items in rank order, with display names. */
  tops: Record<string, { q: string; n: string }[]>;
}

const CLASSIFY_SYSTEM = `You sort English Wikipedia articles into the categories of a daily trivia game, where players name things people are reading about. For each article title, pick the one category it belongs to, or "none":

- film: a movie or film series
- tv: a TV series, show, miniseries or reality show
- actor: a person known mainly as an actor or actress
- music: a person known mainly as a singer, rapper, musician, DJ or composer, or a band or music group
- sport: a person known mainly as an athlete, coach or sports manager
- tech: a company, brand, app, website, video game, software or tech product
- pol: a person known mainly as a politician, head of state or government official
- biz: a person known mainly as a business executive, founder, investor, or online creator (YouTuber, streamer, influencer)

Use "none" for everything else: places, events, concepts, lists, sports teams and seasons, fictional characters, and people known mainly for a crime, a death, an accident or a scandal. When a title is ambiguous, choose the meaning a reader that day most likely wanted.`;

const NICK_SYSTEM = `You help a trivia game recognise answers. For each entry (a name and its category), list what players might type for it instead of the full name: common nicknames, short names, surnames people use alone, abbreviations and acronyms, alternate or original titles, and very common misspellings.

Rules: only strings that clearly mean this entry to most people; no generic words, no strings that more commonly mean something else, nothing offensive. Up to 6 per entry; an empty list is fine. Don't repeat the name itself.`;

const classifySchema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'cat'],
    properties: { i: { type: 'integer' }, cat: { type: 'string', enum: [...CATS, 'none'] } } } } },
};
const nickSchema = {
  type: 'object', additionalProperties: false, required: ['items'],
  properties: { items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'names'],
    properties: { i: { type: 'integer' }, names: { type: 'array', items: { type: 'string' } } } } } },
};

const CAT_NAME: Record<string, string> = { film: 'movie', tv: 'TV show', actor: 'actor', music: 'music', sport: 'sports', tech: 'tech', pol: 'politics', biz: 'business' };

/**
 * GitHub Actions: identity federation reads a GitHub token from a file, and GitHub's tokens last about
 * 5 minutes. Write a fresh one now and every 4 minutes while the pass runs. Returns a stop function.
 */
async function keepGithubToken(log: (...a: unknown[]) => void): Promise<() => void> {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: tok, ANTHROPIC_IDENTITY_TOKEN_FILE: file } = process.env;
  if (!url || !tok || !file) return () => {};
  const write = async () => {
    const r = await fetch(`${url}&audience=${encodeURIComponent('https://api.anthropic.com')}`, { headers: { authorization: `Bearer ${tok}` } });
    if (!r.ok) throw new Error(`GitHub token ${r.status}`);
    writeFileSync(file, ((await r.json()) as { value: string }).value);
  };
  await write();
  const id = setInterval(() => write().catch((e) => log('GitHub token refresh failed:', String(e))), 4 * 60e3);
  return () => clearInterval(id);
}

const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Applies an ended batch's results to the cache. Returns how many items changed. */
async function collect(client: Anthropic, cache: PassCache, p: Pending, today: number, log: (...a: unknown[]) => void) {
  let changed = 0, failed = 0;
  for await (const r of await client.messages.batches.results(p.id)) {
    const ids = p.chunks[r.custom_id];
    if (!ids) continue;
    if (r.result.type !== 'succeeded' || r.result.message.stop_reason !== 'end_turn') { failed++; continue; }
    const text = r.result.message.content.find((b) => b.type === 'text');
    let out: { items: { i: number; cat?: string; names?: string[] }[] };
    try { out = JSON.parse(text && text.type === 'text' ? text.text : ''); } catch { failed++; continue; }
    for (const it of out.items) {
      const q = ids[it.i], e = q && cache.ents[q];
      if (!e) continue;
      if (r.custom_id.startsWith('c')) {
        e.m = today;
        // Only fills a gap: Wikidata's answer always wins, and a grim item stays out.
        if (it.cat && it.cat !== 'none' && !e.c) { e.x = it.cat; e.l = undefined; changed++; }
      } else if (it.names) {
        e.k = [...new Set(it.names.map((s) => s.trim()).filter((s) => s && s.length <= 60))].slice(0, 6);
        changed++;
      }
    }
  }
  log(`Claude: applied batch ${p.id} (${changed} items updated, ${failed} requests failed)`);
  return changed;
}

/**
 * Runs the pass. Returns true if anything in the cache changed (so the lists should be rebuilt).
 * Never throws: any problem is logged and the edition goes out without it.
 */
export async function claudePass(cache: PassCache, input: PassInput, opts: { today: number; waitMinutes: number; log: (...a: unknown[]) => void }): Promise<boolean> {
  const { today, log } = opts;
  let stopToken = () => {};
  try {
    stopToken = await keepGithubToken(log);
    const client = new Anthropic();
    let changed = false;

    // Last night's batch, if it ran long.
    if (cache.pending) {
      const b = await client.messages.batches.retrieve(cache.pending.id);
      if (b.processing_status === 'ended') {
        changed = (await collect(client, cache, cache.pending, today, log)) > 0;
        delete cache.pending;
      } else if (today - cache.pending.submitted < 2) {
        log(`Claude: batch ${cache.pending.id} still running from last night; not sending another`);
        return changed;
      } else {
        delete cache.pending; // gave up on it
      }
    }

    const chunkMap: Record<string, string[]> = {};
    const requests: Anthropic.Messages.BatchCreateParams.Request[] = [];
    const unplaced = input.unplaced.filter((x) => cache.ents[x.q] && !catOf(cache.ents[x.q]) && cache.ents[x.q].m == null).slice(0, CLASSIFY_PER_NIGHT);
    chunks(unplaced, CHUNK).forEach((batch, n) => {
      const id = `c${n}`;
      chunkMap[id] = batch.map((x) => x.q);
      requests.push({
        custom_id: id,
        params: {
          model: CLAUDE_MODEL, max_tokens: 16000,
          output_config: { effort: 'low', format: { type: 'json_schema', schema: classifySchema } },
          system: CLASSIFY_SYSTEM,
          messages: [{ role: 'user', content: batch.map((x, i) => `${i}. ${x.title.replace(/_/g, ' ')}`).join('\n') }],
        },
      });
    });
    const tops = Object.entries(input.tops).flatMap(([c, l]) => l.slice(0, NICK_TOP).filter((x) => cache.ents[x.q] && !cache.ents[x.q].k).map((x) => ({ ...x, c })));
    chunks(tops, CHUNK).forEach((batch, n) => {
      const id = `n${n}`;
      chunkMap[id] = batch.map((x) => x.q);
      requests.push({
        custom_id: id,
        params: {
          model: CLAUDE_MODEL, max_tokens: 16000,
          output_config: { effort: 'low', format: { type: 'json_schema', schema: nickSchema } },
          system: NICK_SYSTEM,
          messages: [{ role: 'user', content: batch.map((x, i) => `${i}. ${x.n} (${CAT_NAME[x.c] ?? x.c})`).join('\n') }],
        },
      });
    });
    if (!requests.length) { log('Claude: nothing new to ask'); return changed; }

    const created = await client.messages.batches.create({ requests });
    const pending: Pending = { id: created.id, chunks: chunkMap, submitted: today };
    log(`Claude: batch ${created.id} with ${unplaced.length} titles to sort and ${tops.length} nickname lists (${CLAUDE_MODEL})`);

    const deadline = Date.now() + opts.waitMinutes * 60e3;
    for (;;) {
      const b = await client.messages.batches.retrieve(created.id);
      if (b.processing_status === 'ended') return (await collect(client, cache, pending, today, log)) > 0 || changed;
      if (Date.now() > deadline) {
        cache.pending = pending;
        log(`Claude: batch not done after ${opts.waitMinutes} min; results will be picked up next night`);
        return changed;
      }
      await sleep(30e3);
    }
  } catch (e) {
    log('Claude pass skipped:', e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : String(e));
    return false;
  } finally {
    stopToken();
  }
}
