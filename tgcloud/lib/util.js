export const DAY = 86400;
export const nowSec = () => Math.floor(Date.now() / 1000);

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escAttr = (s) => esc(s).replace(/"/g, '&quot;');

export function clip(s, n) {
  s = String(s ?? '').trim();
  if (s.length <= n) return s;
  let cut = s.slice(0, n - 1);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);   // never split a surrogate pair
  const sp = cut.lastIndexOf(' ');
  if (sp > n * 0.6) cut = cut.slice(0, sp);
  return cut.replace(/[\s,.;:–—-]+$/, '') + '…';
}

export const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
export const plural = (n, one, many = one + 's') => (n === 1 ? one : many);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(unix) { const d = new Date(unix * 1000); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; }
export function fmtDateTime(unix) {
  const d = new Date(unix * 1000);
  return `${fmtDate(unix)}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}
export function fmtOffset(min) {
  if (!min) return 'UTC';
  const a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
  return `UTC${min < 0 ? '-' : '+'}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}
export const fmtHour = (h) => String(h).padStart(2, '0') + ':00';

export function hostOf(url) {
  const m = /^https?:\/\/([^/?#]+)/i.exec(url || '');
  return m ? m[1].replace(/^www\./i, '').replace(/:\d+$/, '') : '';
}
export const isHttpUrl = (u) => /^https?:\/\/[^\s]+$/i.test(u || '');

/** Turns user input ("blog.google/rss", "feed://x.com/rss", "<https://…>") into an http(s) URL or null. */
export function normalizeUrl(input) {
  let s = String(input || '').trim().replace(/^<|>$/g, '').replace(/[)\].,;!?]+$/, '');
  if (/^feed:\/\//i.test(s)) s = 'https://' + s.slice(7);
  else if (/^feed:https?:\/\//i.test(s)) s = s.slice(5);
  if (!/^https?:\/\//i.test(s)) {
    if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(s)) return null;
    s = 'https://' + s;
  }
  s = s.replace(/#.*$/, '');
  return isHttpUrl(s) && s.length <= 2000 ? s : null;
}

/** Cheap guard so users can't point the poller at internal hosts. */
export function isSafeUrl(u) {
  const m = /^https?:\/\/([^/?#@]+@)?([^/?#:]+)(?::(\d+))?/i.exec(u || '');
  if (!m || m[1]) return false;
  const host = m[2].toLowerCase(), port = m[3];
  if (port && port !== '80' && port !== '443') return false;
  if (!host.includes('.')) return false;
  if (/(^localhost$)|(\.(local|internal|localhost|lan|home|corp)$)/.test(host)) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return false;
  }
  return true;
}

export function absUrl(href, base) {
  href = String(href || '').trim();
  if (/^https?:\/\//i.test(href)) return href;
  const b = /^(https?:)\/\/([^/?#]+)([^?#]*)/i.exec(base || '');
  if (!b) return null;
  if (href.startsWith('//')) return b[1] + href;
  if (href.startsWith('/')) return `${b[1]}//${b[2]}${normPath(href)}`;
  const dir = b[3].slice(0, b[3].lastIndexOf('/') + 1) || '/';
  return `${b[1]}//${b[2]}${normPath(dir + href)}`;
}
function normPath(p) {
  const q = p.search(/[?#]/);
  const path = q === -1 ? p : p.slice(0, q), rest = q === -1 ? '' : p.slice(q);
  const out = [];
  for (const seg of path.split('/')) { if (seg === '..') out.pop(); else if (seg !== '.') out.push(seg); }
  return out.join('/') + rest;
}
export const originOf = (u) => { const m = /^(https?:\/\/[^/?#]+)/i.exec(u || ''); return m ? m[1] : ''; };

export function hashtag(label) {
  const t = String(label || '').replace(/[^\p{L}\p{N}]+/gu, '');
  return t && t.length <= 24 && !/^\d+$/.test(t) ? '#' + t : null;
}
