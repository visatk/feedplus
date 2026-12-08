import { ensureUser, getFeed, getSub, listSubs, latestItems, patchUser, unsubscribe } from '../lib/store.js';
import { send, edit, ack, isBlocked } from '../lib/tg.js';
import { screenFor, subscribeCatalog, allowed } from '../lib/flows.js';
import { feedScreen, removeConfirmScreen, emptyDigestScreen } from '../lib/screens.js';
import { deliver } from '../lib/digest.js';
import { nextDelivery } from '../lib/time.js';
import { nowSec } from '../lib/util.js';
import { STORY_CHOICES } from '../lib/config.js';

export default async function (cq) {
  const uid = cq.from.id;
  try {
    if (!(await allowed(uid))) return ack(cq.id, 'Easy there — one tap at a time 🙂');
    let { user } = await ensureUser(cq.from);
    const [ns, act, arg] = String(cq.data || '').split(':');
    if (ns === 'noop') return ack(cq.id);

    // Callbacks from a message that has no chat (10.5 `inline_message_id` mode) edit by inline id.
    const target = cq.message ? { chat_id: cq.message.chat.id, message_id: cq.message.message_id } : { inline_message_id: cq.inline_message_id };
    const lang = user.lang;
    const sendNew = (scr) => send(uid, { ...scr, lang });
    /** Edit the tapped message in place; if Telegram refuses (old/deleted message) send a fresh one. */
    const show = async (scr) => {
      if (!scr) return;
      try { await edit(target, { ...scr, lang }); } catch (e) { if (isBlocked(e)) throw e; await sendNew(scr); }
    };
    const refresh = async (patch) => { await patchUser(uid, patch); user = { ...user, ...patch }; };
    const reschedule = (u) => nextDelivery(nowSec(), u);

    switch (ns) {
      case 'm': {                                   // navigate (edit in place)
        await ack(cq.id);
        return show(await screenFor(act, user, arg));
      }
      case 'n': {                                   // navigate from a digest: keep the digest, open a new message
        await ack(cq.id);
        return sendNew(await screenFor(act, user, arg));
      }
      case 'f': {
        const feedId = Number(arg);
        const feed = await getFeed(feedId);
        const sub = feed && (await getSub(uid, feedId));
        if (!feed || !sub) { await ack(cq.id, 'That feed is gone.', true); return show(await screenFor('list', user)); }
        if (act === 'v') { await ack(cq.id); return show(feedScreen({ feed, sub, latest: await latestItems(feedId, 3) })); }
        if (act === 'rm') { await ack(cq.id); return show(removeConfirmScreen(feed)); }
        if (act === 'rmok') { await unsubscribe(uid, feedId); await ack(cq.id, 'Unsubscribed 🔕'); return show(await screenFor('list', user)); }
        return ack(cq.id);
      }
      case 'a': {                                   // subscribe from the Discover catalog
        await ack(cq.id, 'Subscribing… ⏳');
        const r = await subscribeCatalog(user, Number(arg));
        if (r.status === 'error' || r.status === 'limit') return sendNew(r.screen);
        return show(await screenFor('disc', user));
      }
      case 'd': {                                   // digest now
        await ack(cq.id, 'Preparing your digest… 📰');
        const r = await deliver(user, { mode: 'now' });
        if (!r.sent) await sendNew(emptyDigestScreen({ user, hasSubs: r.reason !== 'no_subs' }));
        return;
      }
      case 'u': {                                   // pause / resume (`:n` = came from a digest → new message)
        if (act === 'pause') { await refresh({ paused: true }); await ack(cq.id, 'Digests paused ⏸'); }
        else { await refresh({ paused: false, nextDigestAt: reschedule(user) }); await ack(cq.id, 'Welcome back ▶️'); }
        const scr = await screenFor('home', user);
        return arg === 'n' ? sendNew(scr) : show(scr);
      }
      case 's': {                                   // settings
        let back = 'set';
        if (act === 'items') await refresh({ maxItems: STORY_CHOICES[(STORY_CHOICES.indexOf(user.maxItems) + 1) % STORY_CHOICES.length] });
        else if (act === 'sum') await refresh({ showSummary: !user.showSummary });
        else if (act === 'img') await refresh({ showImages: !user.showImages });
        else if (act === 'wdg') await refresh({ showWidget: !user.showWidget });
        else if (act === 'hr') {
          const deliverHour = arg === 'r' ? null : Number(arg);
          const u2 = { ...user, deliverHour };
          await refresh({ deliverHour, nextDigestAt: reschedule(u2) });
        } else if (act === 'tz') {
          const u2 = { ...user, tzMin: Number(arg) };
          await refresh({ tzMin: u2.tzMin, ...(user.deliverHour != null ? { nextDigestAt: reschedule(u2) } : {}) });
        }
        await ack(cq.id, act === 'hr' || act === 'tz' ? 'Saved ✅' : undefined);
        return show(await screenFor(back, user));
      }
      default: return ack(cq.id);
    }
  } catch (e) {
    if (isBlocked(e)) return;
    console.error('callback handler failed:', e?.stack || e);
    await ack(cq.id, 'Something went wrong. Please try again.', true);
  }
}
