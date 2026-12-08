// Dependency-free RSS 2.0 / RSS 1.0 (RDF) / Atom parser — Telegram Serverless has no DOMParser and no npm.
import { clip, hashtag, absUrl, isHttpUrl } from './util.js';

const ENT = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', trade: '™', bull: '•',
  middot: '·', laquo: '«', raquo: '»', euro: '€', pound: '£', yen: '¥', deg: '°', times: '×', rarr: '→', larr: '←',
};

export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(cp); } catch { return ''; }
    }
    const v = ENT[e.toLowerCase()];
    return v === undefined ? m : v;
  });
}

/** CDATA → raw content; otherwise decode entities once (so escaped HTML becomes real HTML). */
function unwrap(raw) {
  let had = false;
  const inner = String(raw ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => { had = true; return c; });
  return had ? inner : decodeEntities(inner);
}

export function stripHtml(html) {
  const text = String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text).replace(/\s+/g, ' ').trim();
}
const clean = (body) => stripHtml(unwrap(body));

function findAll(xml, name) {
  const re = new RegExp('<' + name + '(?:\\s([^>]*?))?(?:/>|>([\\s\\S]*?)</' + name + '\\s*>)', 'gi');
  const out = [];
  let m;
  while ((m = re.exec(xml))) out.push({ attrs: m[1] || '', body: m[2] === undefined ? '' : m[2] });
  return out;
}
const first = (xml, name) => findAll(xml, name)[0] || null;

function attr(attrs, name) {
  const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(attrs || '');
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function pickLink(tags) {
  let fallback = null;
  for (const t of tags) {
    const href = attr(t.attrs, 'href');
    const rel = (attr(t.attrs, 'rel') || 'alternate').toLowerCase();
    const text = unwrap(t.body).trim();
    const url = href || (isHttpUrl(text) ? text : '');
    if (!url) continue;
    if (rel === 'alternate') return url;
    if (!fallback && !['self', 'enclosure', 'replies', 'edit', 'related', 'hub'].includes(rel)) fallback = url;
  }
  return fallback;
}

function parseDate(s) {
  if (!s) return 0;
  const t = Date.parse(clean(s));
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

function pickImage(body, htmls) {
  const ok = (u) => (u && /^https?:\/\//i.test(u) && u.length < 1000 ? u : null);
  for (const t of findAll(body, 'media:content')) {
    const url = attr(t.attrs, 'url'), kind = attr(t.attrs, 'medium') + attr(t.attrs, 'type');
    if (!url || /video|audio/i.test(kind)) continue;
    if (/image/i.test(kind) || /\.(jpe?g|png|gif|webp)(\?|$)/i.test(url) || !kind) { const r = ok(url); if (r) return r; }
  }
  for (const t of findAll(body, 'media:thumbnail')) { const r = ok(attr(t.attrs, 'url')); if (r) return r; }
  for (const t of findAll(body, 'enclosure')) {
    const url = attr(t.attrs, 'url');
    if (/^image\//i.test(attr(t.attrs, 'type')) && ok(url)) return url;
  }
  for (const t of findAll(body, 'itunes:image')) { const r = ok(attr(t.attrs, 'href')); if (r) return r; }
  for (const h of htmls) {
    const m = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/i.exec(h || '');
    if (m) { const r = ok(decodeEntities(m[1])); if (r) return r; }
  }
  return null;
}

function authorName(raw) {
  const t = clean(raw);
  const m = /^\S+@\S+\s*\((.+)\)$/.exec(t);          // "mail@x.com (Jane Doe)"
  return (m ? m[1] : t).trim();
}

function parseItem(block) {
  let body = block.body;
  const authors = [];
  for (const a of findAll(body, 'author')) {
    const nm = first(a.body, 'name');
    const t = authorName(nm ? nm.body : a.body);
    if (t && !authors.includes(t)) authors.push(t);
  }
  for (const c of findAll(body, 'dc:creator')) { const t = authorName(c.body); if (t && !authors.includes(t)) authors.push(t); }
  const original = body;
  // nested containers whose <title>/<link> would otherwise shadow the story's own
  body = body.replace(/<(author|og|source|media:community)\b[\s\S]*?<\/\1\s*>/gi, '');

  const descRaw = ['description', 'summary', 'content', 'content:encoded'].map((n) => first(body, n)).filter(Boolean);
  const htmls = descRaw.map((d) => unwrap(d.body));
  const summary = htmls.length ? stripHtml(htmls[0]) : '';

  let title = clean(first(body, 'title')?.body);
  if (!title) title = clip(summary, 90);
  if (!title) return null;

  const link = pickLink(findAll(body, 'link')) || (() => {
    const g = unwrap(first(body, 'guid')?.body || '').trim();
    return isHttpUrl(g) ? g : null;
  })();

  const guid = clean(first(body, 'guid')?.body) || clean(first(body, 'id')?.body) || link || title;
  const date = parseDate(first(body, 'pubDate')?.body) || parseDate(first(body, 'dc:date')?.body)
    || parseDate(first(body, 'published')?.body) || parseDate(first(body, 'updated')?.body);

  const tags = [];
  for (const c of findAll(body, 'category')) {
    const label = attr(c.attrs, 'term') || clean(c.body);
    if (label && !tags.includes(label)) tags.push(label);
  }

  return {
    guid: guid.slice(0, 500),
    title: clip(title, 300),
    link: link && /^https?:\/\//i.test(link) ? link : null,
    summary: clip(summary, 500),
    image: pickImage(original, htmls),
    author: authors.slice(0, 2).join(', ') || null,
    tags: tags.slice(0, 4),
    publishedAt: date,
  };
}

export function parseFeed(input, { maxItems = 60 } = {}) {
  const xml = String(input || '').replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '');
  const head = xml.slice(0, 5000);
  const atom = /<feed[\s>]/i.test(head);
  const rss = /<rss[\s>]/i.test(head) || /<rdf:RDF[\s>]/i.test(head);
  if (!atom && !rss) throw new Error('NOT_A_FEED');

  const meta = xml.replace(/<(item|entry)\b[\s\S]*?<\/\1\s*>/gi, '');
  const parsed = [];
  for (const block of findAll(xml, atom ? 'entry' : 'item')) {
    const it = parseItem(block);
    if (it) parsed.push(it);
    if (parsed.length >= maxItems) break;
  }
  return {
    kind: atom ? 'atom' : 'rss',
    title: clean(first(meta, 'title')?.body) || null,
    siteUrl: pickLink(findAll(meta, 'link')),
    items: parsed,
  };
}

/** Finds <link rel="alternate" type="application/rss+xml"> style autodiscovery tags in an HTML page. */
export function discoverFeedLinks(html, base) {
  const out = [];
  for (const m of String(html || '').matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0].slice(5);
    const rel = attr(tag, 'rel'), type = attr(tag, 'type'), href = attr(tag, 'href');
    if (!href || !/alternate/i.test(rel)) continue;
    if (!/(rss|atom)\+xml|application\/(rdf\+)?xml|text\/xml/i.test(type)) continue;
    const u = absUrl(href, base);
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}
