import { table, integer, text, boolean, index, uniqueIndex, sql } from 'sdk/db';

// NOTE: Telegram Serverless runs with foreign keys OFF, so relations are plain columns and
// integrity (children before parents, orphan sweeps) is enforced in lib/store.js + tasks/cleanup.js.
// All timestamps are unix seconds stored as plain integers.

export const users = table('users', {
  id:           integer('id').primaryKey(),               // Telegram user id (== private chat id)
  firstName:    text('first_name'),
  lang:         text('lang'),
  active:       boolean('active').notNull().default(true), // false once the user blocks the bot
  paused:       boolean('paused').notNull().default(false),
  maxItems:     integer('max_items').notNull().default(5), // stories per feed in a digest
  showSummary:  boolean('show_summary').notNull().default(true),
  showImages:   boolean('show_images').notNull().default(true),
  showWidget:   boolean('show_widget').notNull().default(true),
  tzMin:        integer('tz_min').notNull().default(0),    // UTC offset in minutes
  deliverHour:  integer('deliver_hour'),                   // local hour 0-23, NULL = rolling 24h
  nextDigestAt: integer('next_digest_at').notNull().default(0),
  lastDigestAt: integer('last_digest_at').notNull().default(0),
  createdAt:    integer('created_at').notNull().default(sql`(unixepoch())`),
}, (t) => ({
  dueIdx: index('idx_users_due').on(t.nextDigestAt),
}));

export const feeds = table('feeds', {
  id:           integer('id').primaryKey({ autoIncrement: true }),
  url:          text('url').notNull(),
  title:        text('title'),
  siteUrl:      text('site_url'),
  etag:         text('etag'),
  lastModified: text('last_modified'),
  lastPolledAt: integer('last_polled_at').notNull().default(0),
  lastOkAt:     integer('last_ok_at').notNull().default(0),
  failCount:    integer('fail_count').notNull().default(0),
  createdAt:    integer('created_at').notNull().default(sql`(unixepoch())`),
}, (t) => ({
  urlUq: uniqueIndex('uidx_feeds_url').on(t.url),
}));

export const subs = table('subs', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  userId:    integer('user_id').notNull(),
  feedId:    integer('feed_id').notNull(),
  cursor:    integer('cursor').notNull().default(0),       // highest items.id already delivered/seen
  createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
}, (t) => ({
  pairUq: uniqueIndex('uidx_subs_user_feed').on(t.userId, t.feedId),
  feedIdx: index('idx_subs_feed').on(t.feedId),
}));

export const items = table('items', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  feedId:      integer('feed_id').notNull(),
  guid:        text('guid').notNull(),
  title:       text('title').notNull(),
  link:        text('link'),
  summary:     text('summary'),
  image:       text('image'),
  author:      text('author'),
  tags:        text('tags'),                               // '|' separated
  publishedAt: integer('published_at').notNull().default(0),
  fetchedAt:   integer('fetched_at').notNull().default(sql`(unixepoch())`),
}, (t) => ({
  guidUq:  uniqueIndex('uidx_items_feed_guid').on(t.feedId, t.guid),
  feedIdx: index('idx_items_feed_id').on(t.feedId, t.id),
}));
