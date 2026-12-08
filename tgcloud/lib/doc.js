// A tiny block model rendered two ways: Telegram Rich Message HTML (Bot API 10.x) and a classic
// parse_mode=HTML fallback (<=4096 chars per message). Screens are written once, in this model.
import { esc, escAttr } from './util.js';

export class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));
const part = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : esc(v));
/** Tagged template that HTML-escapes every interpolation unless it is already Raw. */
export const h = (strings, ...vals) => new Raw(strings.reduce((o, s, i) => o + s + (i < vals.length ? part(vals[i]) : ''), ''));
export const inl = (x) => part(x);

// ── inline helpers ─────────────────────────────────────────────
export const b = (x) => h`<b>${x}</b>`;
export const i = (x) => h`<i>${x}</i>`;
export const code = (x) => h`<code>${x}</code>`;
export const mark = (x) => h`<mark>${x}</mark>`;
export const spoiler = (x) => h`<tg-spoiler>${x}</tg-spoiler>`;
export const link = (text, url) => new Raw(`<a href="${escAttr(url)}">${inl(text)}</a>`);
/** Native date-time entity: `fmt` is r (relative) or w?[dD]?[tT]?; `label` is the fallback text. */
export const tm = (unix, fmt, label) => new Raw(`<tg-time unix="${Math.floor(unix)}" format="${fmt}">${inl(label)}</tg-time>`);

// ── block builders ─────────────────────────────────────────────
export const H1 = (t) => ({ k: 'h1', t });
export const H2 = (t) => ({ k: 'h2', t });
export const H3 = (t) => ({ k: 'h3', t });
export const P = (t) => ({ k: 'p', t });
export const QUOTE = (t, o = {}) => ({ k: 'quote', t, ...o });          // { expandable, cite }
export const ASIDE = (t, cite) => ({ k: 'aside', t, cite });
export const FOOT = (t) => ({ k: 'footer', t });
export const HR = () => ({ k: 'hr' });
export const UL = (items) => ({ k: 'ul', items });
export const IMG = (url, cap) => ({ k: 'img', url, cap });
export const DETAILS = (summary, kids, open = false) => ({ k: 'details', summary, kids, open });
export const TABLE = (rows, o = {}) => ({ k: 'table', rows, ...o });      // { head }
/** In-body button row (rich messages only). btn = { text, url | data | copy, style } */
export const BTNS = (row, align) => ({ k: 'btns', row, align });

// ── rich renderer ──────────────────────────────────────────────
function richBtn(x) {
  const st = x.style ? ` style="${x.style}"` : '';
  if (x.url) return `<tg-button type="url"${st} url="${escAttr(x.url)}">${inl(x.text)}</tg-button>`;
  if (x.data) return `<tg-button type="callback_data"${st} data="${escAttr(x.data)}">${inl(x.text)}</tg-button>`;
  if (x.copy) return `<tg-button type="copy_text"${st} text="${escAttr(x.copy)}">${inl(x.text)}</tg-button>`;
  return '';
}

function richBlock(k, o) {
  switch (k.k) {
    case 'h1': case 'h2': case 'h3': return `<${k.k}>${inl(k.t)}</${k.k}>`;
    case 'p': return `<p>${inl(k.t)}</p>`;
    case 'quote': return `<blockquote${k.expandable ? ' expandable' : ''}>${inl(k.t)}${k.cite ? `<cite>${inl(k.cite)}</cite>` : ''}</blockquote>`;
    case 'aside': return `<aside>${inl(k.t)}${k.cite ? `<cite>${inl(k.cite)}</cite>` : ''}</aside>`;
    case 'footer': return `<footer>${inl(k.t)}</footer>`;
    case 'hr': return '<hr/>';
    case 'ul': return `<ul>${k.items.map((x) => `<li>${inl(x)}</li>`).join('')}</ul>`;
    case 'img':
      if (!o.images) return '';
      return k.cap ? `<figure><img src="${escAttr(k.url)}"/><figcaption>${inl(k.cap)}</figcaption></figure>` : `<img src="${escAttr(k.url)}"/>`;
    case 'btns':
      if (!o.buttons || !k.row.length) return '';
      return `<tg-button-row${k.align ? ` align="${k.align}"` : ''}>${k.row.slice(0, 8).map(richBtn).join('')}</tg-button-row>`;
    case 'details': return `<details${k.open ? ' open' : ''}><summary>${inl(k.summary)}</summary>${k.kids.map((x) => richBlock(x, o)).join('')}</details>`;
    case 'table': {
      const [head, ...rest] = k.head ? k.rows : [null, ...k.rows];
      const tr = (r, c) => `<tr>${r.map((x) => `<${c}>${inl(x)}</${c}>`).join('')}</tr>`;
      return `<table bordered compact>${head ? tr(head, 'th') : ''}${rest.map((r) => tr(r, 'td')).join('')}</table>`;
    }
    default: return '';
  }
}

export const renderRich = (doc, o = {}) => doc.map((k) => richBlock(k, { images: true, buttons: true, ...o })).join('');

// ── classic fallback renderer ──────────────────────────────────
const classicInline = (x) => inl(x)
  .replace(/<tg-time[^>]*>([\s\S]*?)<\/tg-time>/g, '$1')
  .replace(/<mark>/g, '<b>').replace(/<\/mark>/g, '</b>');

function classicBlock(k) {
  const c = classicInline;
  switch (k.k) {
    case 'h1': case 'h2': case 'h3': return `<b>${c(k.t)}</b>`;
    case 'p': return c(k.t);
    case 'quote': return `<blockquote${k.expandable ? ' expandable' : ''}>${c(k.t)}${k.cite ? ` — ${c(k.cite)}` : ''}</blockquote>`;
    case 'aside': return `<i>“${c(k.t)}”</i>`;
    case 'footer': return `<i>${c(k.t)}</i>`;
    case 'hr': return '▬▬▬▬▬▬▬▬▬▬';
    case 'ul': return k.items.map((x) => `• ${c(x)}`).join('\n');
    case 'details': return [`<b>${c(k.summary)}</b>`, ...k.kids.map(classicBlock).filter(Boolean)].join('\n');
    case 'table': return k.rows.map((r, n) => (k.head && n === 0 ? `<b>${r.map(c).join(' · ')}</b>` : r.length === 2 ? `• <b>${c(r[0])}</b> — ${c(r[1])}` : `• ${r.map(c).join(' · ')}`)).join('\n');
    default: return '';   // img, btns: dropped (the classic keyboard carries the actions)
  }
}

/** → array of HTML strings, each safely under Telegram's 4096-char limit. */
export function renderClassic(doc, limit = 3800) {
  const parts = [];
  let cur = '';
  for (const text of doc.map(classicBlock).filter(Boolean)) {
    if (cur && cur.length + text.length + 2 > limit) { parts.push(cur); cur = ''; }
    cur += (cur ? '\n\n' : '') + text;
  }
  if (cur) parts.push(cur);
  return parts.length ? parts : ['…'];
}

// ── keyboards (classic inline keyboard with colored buttons, Bot API 9.4 `style`) ──
const withStyle = (o, style) => (style ? { ...o, style } : o);
export const btn = (text, data, style) => withStyle({ text, callback_data: data }, style);
export const urlBtn = (text, url, style) => withStyle({ text, url }, style);
export const copyBtn = (text, value, style) => withStyle({ text, copy_text: { text: String(value).slice(0, 256) } }, style);
export const markup = (rows) => ({ inline_keyboard: rows.filter((r) => r.length) });
