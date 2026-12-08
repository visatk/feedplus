import { api, db, cache, BotApiError } from 'sdk';
import { sql, eq } from 'sdk/db';
import { subs } from '../schema.js';
import { listSubs, patchUser } from './store.js';
import { digestDocs, digestNavKb, briefWidgetHtml } from './screens.js';
import { send } from './tg.js';
import { nextDelivery } from './time.js';
import { WIDGETS_ENABLED, WIDGET_RECHECK_SECS } from './config.js';
import { nowSec, hostOf, fmtDate } from './util.js';

const toItem = (r) => ({ id: r.id, title: r.title, link: r.link, summary: r.summary, image: r.image, author: r.author, tags: r.tags ? r.tags.split('|') : [], publishedAt: r.published_at });

/** Gathers per-feed sections. latest=true ignores cursors and shows the 3 newest stories per feed. */
export async function collect(user, rows, latest) {
  const sections = [];
  for (const r of rows) {
    const cursor = latest ? 0 : r.cursor;
    const stat = await db.get(sql`SELECT COUNT(*) AS c, COALESCE(MAX(id), 0) AS m FROM items WHERE feed_id = ${r.feedId} AND id > ${cursor}`);
    if (!stat || !stat.c) continue;
    const limit = latest ? 3 : user.maxItems;
    const list = (await db.all(sql`SELECT id, title, link, summary, image, author, tags, published_at FROM items WHERE feed_id = ${r.feedId} AND id > ${cursor} ORDER BY published_at DESC, id DESC LIMIT ${limit}`)).map(toItem);
    sections.push({
      subId: r.subId, feedId: r.feedId, title: r.title || hostOf(r.url), site: r.siteUrl, cursor: r.cursor,
      count: latest ? list.length : stat.c, more: latest ? 0 : Math.max(0, stat.c - list.length), maxId: stat.m, items: list,
    });
  }
  return sections;
}

export const topStories = (sections, n = 5) =>
  sections.flatMap((s) => s.items.map((it) => ({ ...it, feed: s.title }))).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, n);

/** Sends the headline widget if Telegram allows it for this bot; otherwise returns false (and remembers for a while). */
export async function trySendWidget(chatId, { sections, total, now }, kb) {
  if (!WIDGETS_ENABLED || (await cache.get('widget:blocked'))) return false;
  const stories = topStories(sections);
  if (!stories.length) return false;
  try {
    await api.sendWidget({
      chat_id: chatId, html: briefWidgetHtml({ stories, total, now }),
      caption: `📰 Daily Brief · ${total} new ${total === 1 ? 'story' : 'stories'}`, ...(kb ? { reply_markup: kb } : {}),
    });
    return true;
  } catch (e) {
    if (!(e instanceof BotApiError)) throw e;
    if (/WIDGET_NOT_ALLOWED/i.test(e.description || '')) await cache.set('widget:blocked', 1, { ttl: WIDGET_RECHECK_SECS });
    console.warn('widget not sent:', e.description);
    return false;
  }
}

/**
 * Delivers a digest. mode 'scheduled' stays silent when nothing is new; mode 'now' falls back to the
 * latest stories. Cursors only advance for real digests.
 */
export async function deliver(user, { mode = 'scheduled', now = nowSec() } = {}) {
  const rows = await listSubs(user.id);
  if (!rows.length) return { sent: false, reason: 'no_subs' };
  let sections = await collect(user, rows, false);
  let latestMode = false;
  if (!sections.length && mode === 'now') { sections = await collect(user, rows, true); latestMode = true; }
  const next = nextDelivery(now, user);
  if (!sections.length) {
    if (mode === 'scheduled') await patchUser(user.id, { nextDigestAt: next });
    return { sent: false, reason: 'nothing_new' };
  }
  const total = sections.reduce((n, s) => n + s.count, 0);
  const u2 = { ...user, nextDigestAt: latestMode ? user.nextDigestAt : next };
  const nav = digestNavKb(u2);

  if (user.showWidget) await trySendWidget(user.id, { sections, total, now });
  const docs = digestDocs({ sections, total, now, user: u2, latestMode });
  for (let n = 0; n < docs.length; n++) {
    await send(user.id, { doc: docs[n], kb: n === docs.length - 1 ? nav : undefined, lang: user.lang, silent: n > 0 });
  }
  if (!latestMode) {
    for (const s of sections) if (s.maxId > s.cursor) await db.update(subs).set({ cursor: s.maxId }).where(eq(subs.id, s.subId)).run();
    await patchUser(user.id, { lastDigestAt: now, nextDigestAt: next });
  }
  return { sent: true, latestMode, total, parts: docs.length };
}
