import { db } from 'sdk';
import { sql } from 'sdk/db';
import { LIMITS } from '../lib/config.js';
import { nowSec, DAY } from '../lib/util.js';

// Runs daily (schedule "cleanup"). No foreign keys → orphans are swept here.
export default async function () {
  const old = nowSec() - LIMITS.itemRetentionDays * DAY;
  await db.run(sql`DELETE FROM items WHERE fetched_at < ${old}`);
  await db.run(sql`DELETE FROM subs WHERE feed_id NOT IN (SELECT id FROM feeds) OR user_id NOT IN (SELECT id FROM users)`);
  await db.run(sql`DELETE FROM items WHERE feed_id NOT IN (SELECT id FROM feeds)`);
  await db.run(sql`DELETE FROM feeds WHERE id NOT IN (SELECT DISTINCT feed_id FROM subs)`);
  console.log('cleanup done');
}
