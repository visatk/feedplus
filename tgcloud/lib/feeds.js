import { db, fetch } from 'sdk';
import { eq, lt, desc, sql, and } from 'sdk/db';
import { feeds, items } from '../schema.js';
import { parseFeed, discoverFeedLinks } from './feedparse.js';
import { getOrCreateFeed } from './store.js';
import { LIMITS } from './config.js';
import { normalizeUrl, isSafeUrl, originOf, chunk, nowSec, DAY } from './util.js';

const UA = 'FeedPulseBot/1.0 (Telegram RSS reader)';
const ACCEPT = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, text/html;q=0.5, */*;q=0.3';
const COMMON_PATHS = ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml'];

export class FeedError extends Error { constructor(code) { super(code); this.code = code; } }

const get = (url, headers = {}) => fetch(url, { headers: { 'User-Agent': UA, Accept: ACCEPT, ...headers } });

async function probe(url) {
  let res;
  try { res = await get(url); } catch { return { err: 'UNREACHABLE' }; }
  if (!res.ok) return { err: `HTTP_${res.status}` };
  const text = (await res.text()).slice(0, LIMITS.maxXmlChars);
  try { return { parsed: parseFeed(text), res }; } catch { return { html: text }; }
}

/** Accepts a feed URL *or* a normal website URL (autodiscovery) and returns the parsed feed. */
export async function resolveFeed(input) {
  const url = normalizeUrl(input);
  if (!url || !isSafeUrl(url)) throw new FeedError('BAD_URL');
  const tried = new Set([url]);
  const first = await probe(url);
  const pack = (u, r) => ({ url: u, parsed: r.parsed, etag: r.res.headers.get('etag') || null, lastModified: r.res.headers.get('last-modified') || null });
  if (first.parsed) return pack(url, first);
  if (first.html) {
    const candidates = [...discoverFeedLinks(first.html, url).slice(0, 3), ...COMMON_PATHS.slice(0, 4).map((p) => originOf(url) + p)];
    for (const c of candidates) {
      if (tried.has(c) || !isSafeUrl(c)) continue;
      tried.add(c);
      const r = await probe(c);
      if (r.parsed) return pack(c, r);
    }
  }
  throw new FeedError(first.err || 'NOT_A_FEED');
}

/** Stores a resolved feed (idempotent) together with its current stories. */
export async function saveFeed(resolved) {
  const feed = await getOrCreateFeed(resolved.url, { title: resolved.parsed.title, siteUrl: resolved.parsed.siteUrl, etag: resolved.etag, lastModified: resolved.lastModified });
  await storeItems(feed.id, resolved.parsed.items, nowSec());
  return feed;
}

/** Inserts stories we have not seen. Ascending ids follow publication order, so `cursor` = "seen up to". */
export async function storeItems(feedId, list, now) {
  if (!list.length) return 0;
  const recent = await db.select({ guid: items.guid }).from(items).where(eq(items.feedId, feedId)).orderBy(desc(items.id)).limit(300).all();
  const seen = new Set(recent.map((r) => r.guid));
  const cutoff = now - LIMITS.itemAgeMaxDays * DAY;
  const fresh = list
    .map((it, n) => ({ it, n }))
    .filter(({ it }) => !seen.has(it.guid) && (!it.publishedAt || it.publishedAt >= cutoff))
    .sort((a, b) => ((a.it.publishedAt || now) - (b.it.publishedAt || now)) || (b.n - a.n))
    .slice(-40)
    .map(({ it }) => ({
      feedId, guid: it.guid, title: it.title, link: it.link, summary: it.summary, image: it.image, author: it.author,
      tags: it.tags.join('|') || null, publishedAt: Math.min(it.publishedAt || now, now), fetchedAt: now,
    }));
  for (const part of chunk(fresh, 8)) {
    try { await db.insert(items).values(part).run(); }
    catch { for (const row of part) { try { await db.insert(items).values(row).run(); } catch { /* duplicate */ } } }
  }
  return fresh.length;
}

export async function pollFeed(f, now) {
  const headers = {};
  if (f.etag) headers['If-None-Match'] = f.etag;
  if (f.lastModified) headers['If-Modified-Since'] = f.lastModified;
  try {
    const res = await get(f.url, headers);
    if (res.status === 304) {
      await db.update(feeds).set({ lastPolledAt: now, lastOkAt: now, failCount: 0 }).where(eq(feeds.id, f.id)).run();
      return 0;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = parseFeed((await res.text()).slice(0, LIMITS.maxXmlChars));
    const added = await storeItems(f.id, parsed.items, now);
    await db.update(feeds).set({
      title: parsed.title || f.title, siteUrl: parsed.siteUrl || f.siteUrl,
      etag: res.headers.get('etag') || null, lastModified: res.headers.get('last-modified') || null,
      lastPolledAt: now, lastOkAt: now, failCount: 0,
    }).where(eq(feeds.id, f.id)).run();
    return added;
  } catch (e) {
    console.warn('poll failed', f.url, e?.message || e);
    await db.update(feeds).set({ lastPolledAt: now, failCount: sql`${feeds.failCount} + 1` }).where(eq(feeds.id, f.id)).run();
    return 0;
  }
}

/** Feeds that have subscribers and are due (back-off grows with consecutive failures). */
export async function dueFeeds(now, limit) {
  const rows = await db.select().from(feeds)
    .where(and(lt(feeds.lastPolledAt, now - LIMITS.feedStaleSecs), sql`EXISTS (SELECT 1 FROM subs WHERE subs.feed_id = ${feeds.id})`))
    .orderBy(feeds.lastPolledAt).limit(limit * 3).all();
  return rows.filter((f) => now - f.lastPolledAt >= LIMITS.feedStaleSecs * (1 + Math.min(f.failCount, 10))).slice(0, limit);
}
