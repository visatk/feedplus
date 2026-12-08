import { tasks } from 'sdk';
import { dueFeeds, pollFeed } from '../lib/feeds.js';
import { LIMITS } from '../lib/config.js';
import { nowSec } from '../lib/util.js';

// Runs every 30 minutes (schedule "poll"). Keeps scheduled runs short: a handful of feeds, then re-enqueue.
export default async function () {
  const now = nowSec();
  const batch = await dueFeeds(now, LIMITS.pollBatch);
  let added = 0;
  for (const f of batch) added += await pollFeed(f, nowSec());
  console.log(`polled ${batch.length} feed(s), ${added} new stor${added === 1 ? 'y' : 'ies'}`);
  if (batch.length === LIMITS.pollBatch) await tasks.enqueue('pollFeeds', {}, { delay: 3 });
}
