import { db } from 'sdk';
import { eq, and, desc, sql } from 'sdk/db';
import { users, feeds, subs, items } from '../schema.js';
import { nowSec, DAY } from './util.js';
import { nextDelivery } from './time.js';

// ── users ──────────────────────────────────────────────────────
export const getUser = async (id) => (await db.select().from(users).where(eq(users.id, id)).get()) ?? null;
export const patchUser = (id, patch) => db.update(users).set(patch).where(eq(users.id, id)).run();

export async function ensureUser(from) {
  const existing = await getUser(from.id);
  if (existing) {
    const patch = {};
    if (!existing.active) { patch.active = true; patch.nextDigestAt = nextDelivery(nowSec(), existing); }
    if (from.first_name && from.first_name !== existing.firstName) patch.firstName = from.first_name;
    if (from.language_code && from.language_code !== existing.lang) patch.lang = from.language_code;
    if (Object.keys(patch).length) await patchUser(from.id, patch);
    return { user: { ...existing, ...patch }, created: false };
  }
  const now = nowSec();
  await db.insert(users).values({
    id: from.id, firstName: from.first_name ?? null, lang: from.language_code ?? null, nextDigestAt: now + DAY, createdAt: now,
  }).onConflictDoUpdate({ target: users.id, set: { active: true } }).run();
  return { user: await getUser(from.id), created: true };
}

// ── feeds ──────────────────────────────────────────────────────
export const getFeed = async (id) => (await db.select().from(feeds).where(eq(feeds.id, id)).get()) ?? null;
export const getFeedByUrl = async (url) => (await db.select().from(feeds).where(eq(feeds.url, url)).get()) ?? null;

export async function getOrCreateFeed(url, meta) {
  const found = await getFeedByUrl(url);
  if (found) return found;
  try {
    await db.insert(feeds).values({ url, title: meta.title ?? null, siteUrl: meta.siteUrl ?? null, etag: meta.etag ?? null, lastModified: meta.lastModified ?? null, lastPolledAt: nowSec(), lastOkAt: nowSec() }).run();
  } catch { /* lost a race with another user adding the same feed */ }
  return getFeedByUrl(url);
}

// ── subscriptions ──────────────────────────────────────────────
export const countSubs = (userId) => db.$count(subs, eq(subs.userId, userId));
export const getSub = async (userId, feedId) => (await db.select().from(subs).where(and(eq(subs.userId, userId), eq(subs.feedId, feedId))).get()) ?? null;

export async function listSubs(userId) {
  const rows = await db.all(sql`SELECT s.id AS sid, s.feed_id AS fid, s.cursor AS cursor, s.created_at AS since,
      f.title AS title, f.site_url AS site, f.url AS url, f.fail_count AS fails
    FROM subs s JOIN feeds f ON f.id = s.feed_id WHERE s.user_id = ${userId} ORDER BY s.id ASC`);
  return rows.map((r) => ({ subId: r.sid, feedId: r.fid, cursor: r.cursor, since: r.since, title: r.title, siteUrl: r.site, url: r.url, failCount: r.fails }));
}

export async function subscribe(userId, feedId) {
  if (await getSub(userId, feedId)) return false;
  const m = await db.get(sql`SELECT COALESCE(MAX(id), 0) AS m FROM items WHERE feed_id = ${feedId}`);
  try { await db.insert(subs).values({ userId, feedId, cursor: m?.m ?? 0 }).run(); } catch { return false; }
  return true;
}

export async function unsubscribe(userId, feedId) {
  await db.delete(subs).where(and(eq(subs.userId, userId), eq(subs.feedId, feedId))).run();
  if ((await db.$count(subs, eq(subs.feedId, feedId))) === 0) {   // no foreign keys: children first, then the parent
    await db.delete(items).where(eq(items.feedId, feedId)).run();
    await db.delete(feeds).where(eq(feeds.id, feedId)).run();
  }
}

export const latestItems = (feedId, n = 3) =>
  db.select().from(items).where(eq(items.feedId, feedId)).orderBy(desc(items.publishedAt), desc(items.id)).limit(n).all();
