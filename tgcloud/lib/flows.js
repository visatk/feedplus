import { api, kv, cache } from 'sdk';
import { countSubs, listSubs, subscribe, getSub, latestItems } from './store.js';
import { resolveFeed, saveFeed, FeedError } from './feeds.js';
import { send, typing, thinking, react } from './tg.js';
import {
  homeScreen, listScreen, addPromptScreen, discoverScreen, settingsScreen, hoursScreen, tzScreen, helpScreen,
  feedAddedScreen, alreadyScreen, limitScreen, errorScreen,
} from './screens.js';
import { LIMITS, CATALOG, DEFAULT_FEED } from './config.js';

export async function screenFor(name, user, arg = 0) {
  switch (name) {
    case 'home': return homeScreen({ user, subCount: await countSubs(user.id) });
    case 'list': return listScreen({ rows: await listSubs(user.id), page: Number(arg) || 0 });
    case 'add': return addPromptScreen();
    case 'disc': return discoverScreen({ subscribedUrls: (await listSubs(user.id)).map((r) => r.url) });
    case 'set': return settingsScreen(user);
    case 'hr': return hoursScreen(user);
    case 'tz': return tzScreen(user);
    case 'help': return helpScreen();
    default: return null;
  }
}

/** Subscribes `user` to a feed/site URL. Returns { status, feed?, screen? }. */
export async function subscribeUrl(user, input) {
  if ((await countSubs(user.id)) >= LIMITS.maxFeedsPerUser) return { status: 'limit', screen: limitScreen() };
  let resolved;
  try { resolved = await resolveFeed(input); }
  catch (e) { return { status: 'error', screen: errorScreen(e instanceof FeedError ? e.code : 'UNREACHABLE', input) }; }
  const feed = await saveFeed(resolved);
  if (!(await subscribe(user.id, feed.id))) return { status: 'exists', feed, screen: alreadyScreen(feed) };
  return { status: 'added', feed, screen: feedAddedScreen({ feed, latest: await latestItems(feed.id, 3), user }) };
}

/** The "paste a link" flow: reaction → typing → animated thinking draft → result card. */
export async function addFeedFlow(user, input, message) {
  const chatId = user.id;
  if (message) await react(chatId, message.message_id, '👀');
  await typing(chatId);
  await thinking(chatId, 'Looking for that feed…');
  const r = await subscribeUrl(user, input);
  if (message && r.status === 'added') await react(chatId, message.message_id, '🔥');
  await send(chatId, { ...r.screen, lang: user.lang });
  return r;
}

export async function subscribeCatalog(user, idx) {
  const c = CATALOG[idx];
  return c ? subscribeUrl(user, c.url) : { status: 'error' };
}

/** First-run: pre-subscribe to the default feed so the very first digest is never empty. */
export async function onboard(user) {
  try {
    const feed = await saveFeed(await resolveFeed(DEFAULT_FEED.url));
    await subscribe(user.id, feed.id);
    return { feed, latest: await latestItems(feed.id, 3) };
  } catch (e) {
    console.warn('onboarding feed failed:', e?.message || e);
    return {};
  }
}

const COMMANDS = [
  { command: 'start', description: 'Open FeedPulse' }, { command: 'add', description: 'Add a feed or website' },
  { command: 'list', description: 'Your subscriptions' }, { command: 'digest', description: 'Get your digest now' },
  { command: 'discover', description: 'Browse popular feeds' }, { command: 'brief', description: 'Headline widget' },
  { command: 'settings', description: 'Delivery time and style' }, { command: 'help', description: 'How it works' },
];
/** Registers the command menu once (kv.add is atomic: only the first caller wins). */
export async function ensureCommands() {
  if (!(await kv.add('init:commands:v1', 1))) return;
  try { await api.setMyCommands({ commands: COMMANDS }); } catch (e) { await kv.delete('init:commands:v1'); }
}

/** At most 12 interactions per 5 seconds per user. */
export async function allowed(userId) {
  return (await cache.incr(`rl:${userId}`, 1, { ttl: 5 })) <= 12;
}
