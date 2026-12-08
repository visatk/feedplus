import { db, tasks, BotApiError } from 'sdk';
import { eq, and, gt, lte, asc } from 'sdk/db';
import { users } from '../schema.js';
import { deliver } from '../lib/digest.js';
import { isBlocked } from '../lib/tg.js';
import { patchUser } from '../lib/store.js';
import { LIMITS } from '../lib/config.js';
import { nowSec } from '../lib/util.js';

// Runs every 10 minutes (schedule "dispatch"). Sends each due user their 24h digest.
export default async function () {
  const now = nowSec();
  const due = await db.select().from(users)
    .where(and(eq(users.active, true), eq(users.paused, false), gt(users.nextDigestAt, 0), lte(users.nextDigestAt, now)))
    .orderBy(asc(users.nextDigestAt)).limit(LIMITS.dispatchBatch).all();

  for (const u of due) {
    // Claim the user (compare-and-set on next_digest_at) so overlapping runs can never double-send.
    const claim = await db.update(users).set({ nextDigestAt: now + LIMITS.retrySecs })
      .where(and(eq(users.id, u.id), eq(users.nextDigestAt, u.nextDigestAt))).run();
    if (!claim.rowsAffected) continue;
    try {
      await deliver(u, { mode: 'scheduled', now });
    } catch (e) {
      if (isBlocked(e)) { await patchUser(u.id, { active: false }); continue; }
      if (e instanceof BotApiError && e.parameters?.retry_after) {          // flood control: back off, continue later
        await patchUser(u.id, { nextDigestAt: now + e.parameters.retry_after + 5 });
        return tasks.enqueue('dispatch', {}, { delay: e.parameters.retry_after + 5 });
      }
      console.error('digest failed for', u.id, e?.stack || e);               // stays claimed → retried in retrySecs
    }
  }
  if (due.length === LIMITS.dispatchBatch) await tasks.enqueue('dispatch', {}, { delay: 2 });   // more users waiting
}
