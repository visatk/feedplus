import { api, BotApiError } from 'sdk';
import { renderRich, renderClassic } from './doc.js';

const RTL = new Set(['ar', 'fa', 'he', 'ur', 'ps', 'ku', 'sd', 'ug', 'yi']);
const rich = (doc, lang, o) => ({ html: renderRich(doc, o), ...(RTL.has(String(lang || '').slice(0, 2)) ? { is_rtl: true } : {}) });
// 1) full rich message  2) rich without images / in-body buttons  3) classic HTML
const ATTEMPTS = [{ images: true, buttons: true }, { images: false, buttons: false }];

export const isBlocked = (e) => e instanceof BotApiError && (e.code === 403 || /chat not found|user is deactivated|bot was blocked/i.test(e.description || ''));
const isNotModified = (e) => e instanceof BotApiError && /message is not modified/i.test(e.description || '');
const canFallback = (e) => e instanceof BotApiError && e.code === 400 && !isBlocked(e) && !isNotModified(e);

/** Sends a document as a rich message, degrading gracefully. Returns the last sent Message. */
export async function send(chatId, { doc, kb, lang, silent = false }) {
  const base = { chat_id: chatId, ...(silent ? { disable_notification: true } : {}), ...(kb ? { reply_markup: kb } : {}) };
  for (const o of ATTEMPTS) {
    try { return await api.sendRichMessage({ ...base, rich_message: rich(doc, lang, o) }); }
    catch (e) { if (!canFallback(e)) throw e; console.warn('rich send failed:', e.description); }
  }
  const parts = renderClassic(doc);
  let last;
  for (let n = 0; n < parts.length; n++) {
    last = await api.sendMessage({
      chat_id: chatId, text: parts[n], parse_mode: 'HTML', link_preview_options: { is_disabled: true },
      ...(silent || n > 0 ? { disable_notification: true } : {}),
      ...(n === parts.length - 1 && kb ? { reply_markup: kb } : {}),
    });
  }
  return last;
}

/** Edits a message in place. target = { chat_id, message_id } | { inline_message_id }. */
export async function edit(target, { doc, kb, lang }) {
  const base = { ...target, ...(kb ? { reply_markup: kb } : {}) };
  for (const o of ATTEMPTS) {
    try { return await api.editMessageText({ ...base, rich_message: rich(doc, lang, o) }); }
    catch (e) { if (isNotModified(e)) return null; if (!canFallback(e)) throw e; }
  }
  try {
    return await api.editMessageText({ ...base, text: renderClassic(doc)[0], parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  } catch (e) { if (isNotModified(e)) return null; throw e; }
}

// best-effort niceties — never allowed to break a flow
const quiet = async (fn) => { try { await fn(); } catch (e) { console.warn('non-critical:', e?.description || e?.message || e); } };
export const typing = (chatId) => quiet(() => api.sendChatAction({ chat_id: chatId, action: 'typing' }));
export const react = (chatId, messageId, emoji) => quiet(() => api.setMessageReaction({ chat_id: chatId, message_id: messageId, reaction: [{ type: 'emoji', emoji }] }));
/** Streams an animated "Thinking…" draft (rich-message drafts) while we do slow work. */
export const thinking = (chatId, text) => quiet(() => api.sendRichMessageDraft({
  chat_id: chatId, draft_id: Math.floor(Math.random() * 2_000_000_000) + 1,
  rich_message: { html: `<tg-thinking>${text}</tg-thinking>` },
}));
export const ack = (id, text, alert = false) => quiet(() => api.answerCallbackQuery({ callback_query_id: id, ...(text ? { text, show_alert: alert } : {}) }));
