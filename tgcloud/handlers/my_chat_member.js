import { patchUser, getUser } from '../lib/store.js';
import { nextDelivery } from '../lib/time.js';
import { nowSec } from '../lib/util.js';

/** Tracks users blocking / unblocking the bot so we never queue digests for dead chats. */
export default async function (update) {
  if (update.chat?.type !== 'private') return;
  const status = update.new_chat_member?.status;
  const user = await getUser(update.chat.id);
  if (!user) return;
  if (status === 'kicked' || status === 'left') await patchUser(user.id, { active: false });
  else if (status === 'member' && !user.active) await patchUser(user.id, { active: true, nextDigestAt: nextDelivery(nowSec(), user) });
}
