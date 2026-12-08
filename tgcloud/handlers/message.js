import { ensureUser } from '../lib/store.js';
import { listSubs, latestItems } from '../lib/store.js';
import { send, isBlocked } from '../lib/tg.js';
import { screenFor, addFeedFlow, onboard, ensureCommands, allowed } from '../lib/flows.js';
import { welcomeScreen, hintScreen, emptyDigestScreen, briefScreen } from '../lib/screens.js';
import { deliver, collect, trySendWidget, topStories } from '../lib/digest.js';
import { normalizeUrl } from '../lib/util.js';
import { nowSec } from '../lib/util.js';

const parseCommand = (t) => { const m = /^\/([a-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(t); return m ? { name: m[1].toLowerCase(), args: (m[2] || '').trim() } : null; };
const firstUrl = (t) => {
  const m = /https?:\/\/[^\s<>"']+/i.exec(t);
  if (m) return normalizeUrl(m[0]);
  return /^\S+$/.test(t) ? normalizeUrl(t) : null;
};

export default async function (message) {
  if (message.chat.type !== 'private' || !message.from || message.from.is_bot || !message.text) return;
  const uid = message.from.id;
  try {
    if (!(await allowed(uid))) return;
    await ensureCommands();
    const { user, created } = await ensureUser(message.from);
    const text = message.text.trim();
    const cmd = parseCommand(text);
    const reply = (scr) => send(uid, { ...scr, lang: user.lang });

    if (cmd) {
      switch (cmd.name) {
        case 'start': {
          if (!created) return reply(await screenFor('home', user));
          const { feed, latest } = await onboard(user);
          return reply(welcomeScreen({ user, feed, latest }));
        }
        case 'add': {
          const url = cmd.args && firstUrl(cmd.args);
          return url ? addFeedFlow(user, url, message) : cmd.args ? addFeedFlow(user, cmd.args, message) : reply(await screenFor('add', user));
        }
        case 'list': return reply(await screenFor('list', user));
        case 'discover': return reply(await screenFor('disc', user));
        case 'settings': return reply(await screenFor('set', user));
        case 'help': return reply(await screenFor('help', user));
        case 'digest': {
          const r = await deliver(user, { mode: 'now' });
          if (!r.sent) await reply(emptyDigestScreen({ user, hasSubs: r.reason !== 'no_subs' }));
          return;
        }
        case 'brief': return sendBrief(user, reply);
        default: return reply(await screenFor('home', user));
      }
    }
    const url = firstUrl(text);
    if (url) return addFeedFlow(user, url, message);
    return reply(hintScreen());
  } catch (e) {
    if (isBlocked(e)) return;
    console.error('message handler failed:', e?.stack || e);
  }
}

async function sendBrief(user, reply) {
  const rows = await listSubs(user.id);
  let sections = await collect(user, rows, false);
  let isNew = true;
  if (!sections.length) { sections = await collect(user, rows, true); isNew = false; }
  if (!sections.length) return reply(emptyDigestScreen({ user, hasSubs: rows.length > 0 }));
  const total = sections.reduce((n, s) => n + s.count, 0);
  const now = nowSec();
  if (await trySendWidget(user.id, { sections, total, now })) return;
  const note = '🧩 Telegram is still rolling widgets out to bots, so here is the rich-card version of your brief.';
  return reply(briefScreen({ stories: topStories(sections), total, now, note: isNew ? note : `${note} (Showing your latest stories.)` }));
}
