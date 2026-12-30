/**
 * Host half of the ebook reader bundle.
 *
 * The Client half renders the reader; this half answers two same-origin routes
 * under `/ebook-api/`, so the page never needs a cross-origin request:
 *
 *   GET /ebook-api/search?q=…&limit=…
 *   GET /ebook-api/download?u=…
 *
 * `search` reads Baidu's server-rendered result page with a browser user agent and
 * follows each Baidu redirect to the site it really points at, so the list shows
 * the destination rather than `baidu.com/link`. `download` fetches one link the
 * user pressed and returns its bytes only when the target is a file.
 */

const USER_AGENT = 'dsh-ebook-reader/0.4 (local plugin)';
const BAIDU_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MAX_BYTES = 40 * 1024 * 1024;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function errorResponse(status, message) {
  return jsonResponse({ error: message }, status);
}

const cookieJar = new Map();

function cookieHeader() {
  return Array.from(cookieJar.entries()).map(([key, value]) => key + '=' + value).join('; ');
}

function rememberCookies(response) {
  const list = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  for (const item of list) {
    const pair = String(item).split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) cookieJar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

/** Baidu answers a suspicious client with a captcha redirect or page. */
function looksBlocked(response, html) {
  const target = response.url || '';
  if (/seccaptcha|wappass|verify/i.test(target)) return true;
  return typeof html === 'string' && html.length < 8000 && /seccaptcha|captcha|安全验证/.test(html);
}

async function fetchWithTimeout(url, timeoutMs, accept, ua) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      'user-agent': ua || USER_AGENT,
      accept: accept || '*/*',
      'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
    };
    const cookies = cookieHeader();
    if (cookies) headers.cookie = cookies;
    const response = await fetch(url, { redirect: 'follow', signal: controller.signal, headers });
    rememberCookies(response);
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------- baidu */

function stripTags(text) {
  return String(text)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (all, code) => String.fromCharCode(Number(code)));
}

function hostOf(url) {
  try { return new URL(url).host; } catch (error) { return ''; }
}

/** Keep only the leading plain sentence of a Baidu snippet. */
function cleanSnippet(value) {
  return stripTags(value || '')
    .replace(/&(?:lt|gt|#\d+);[\s\S]*$/, '')
    .split(/[<{]/)[0]
    .replace(/^[\s·\-|]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

/** Parse the server-rendered Baidu result page into title/link/snippet rows. */
function parseBaidu(html) {
  const clean = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  const heading = /<h3[^>]*>([\s\S]*?)<\/h3>/gi;
  let match;
  while ((match = heading.exec(clean)) !== null && out.length < 20) {
    const anchor = /<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(match[1]);
    if (!anchor) continue;
    const title = stripTags(anchor[2]).replace(/\s+/g, ' ').trim();
    const href = anchor[1];
    if (!title || !href || !/^https?:\/\//i.test(href)) continue;
    const after = clean.slice(match.index + match[0].length, match.index + match[0].length + 2500);
    const abstract = /class="[^"]*(?:abstract|content-right|c-span-last|summary)[^"]*"[^>]*>([\s\S]{0,700}?)<\/(?:div|span)>/i.exec(after);
    out.push({
      source: 'baidu',
      id: href,
      title: title.slice(0, 160),
      author: '',
      language: '',
      host: hostOf(href),
      snippet: cleanSnippet(abstract ? abstract[1] : after),
      pageUrl: href,
      downloadable: true,
    });
  }
  return out;
}

/** Follow one Baidu redirect to the real destination; the rank URL hides it. */
async function resolveTarget(url) {
  if (!/^https?:\/\/(?:www\.)?baidu\.com\/link\?/i.test(url)) return { url, host: hostOf(url) };
  try {
    const response = await fetchWithTimeout(url, 6000, 'text/html', BAIDU_UA);
    const finalUrl = response.url || url;
    return { url: finalUrl, host: hostOf(finalUrl) };
  } catch (error) {
    return { url, host: hostOf(url) };
  }
}

async function baiduHome() {
  if (cookieJar.has('BAIDUID')) return;
  try { await fetchWithTimeout('https://www.baidu.com/', 12000, 'text/html', BAIDU_UA); } catch (error) { /* cookies are optional */ }
}

async function baiduPage(query, limit) {
  const target = 'https://www.baidu.com/s?wd=' + encodeURIComponent(query) + '&rn=' + Math.max(10, Math.min(30, limit));
  await baiduHome();
  let results = [];
  // Baidu answers a verification page when it distrusts the client: back off and retry.
  for (let attempt = 0; attempt < 3 && !results.length; attempt += 1) {
    if (attempt > 0) await new Promise((done) => setTimeout(done, 900 * attempt));
    const response = await fetchWithTimeout(target, 20000, 'text/html,application/xhtml+xml', BAIDU_UA);
    if (!response.ok && response.status !== 302) continue;
    const html = await response.text();
    if (looksBlocked(response, html)) continue;
    results = parseBaidu(html);
  }
  return results;
}

/* ------------------------------------------------------------------- bing */

function parseBing(html) {
  const clean = String(html).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  const blocks = clean.split(/<li class="b_algo"/i).slice(1);
  for (const block of blocks) {
    const anchor = /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!anchor) continue;
    const title = stripTags(anchor[2]).replace(/\s+/g, ' ').trim();
    const href = anchor[1];
    if (!title || !/^https?:\/\//i.test(href)) continue;
    const paragraph = /<p[^>]*>([\s\S]{0,800}?)<\/p>/i.exec(block);
    out.push({
      source: 'bing',
      id: href,
      title: title.slice(0, 160),
      author: '',
      language: '',
      host: hostOf(href),
      snippet: cleanSnippet(paragraph ? paragraph[1] : block),
      pageUrl: href,
      downloadable: false,
    });
    if (out.length >= 20) break;
  }
  return out;
}

async function searchBing(query, limit) {
  const target = 'https://cn.bing.com/search?q=' + encodeURIComponent(query) + '&setlang=zh-Hans&count=' + Math.max(10, Math.min(30, limit));
  const response = await fetchWithTimeout(target, 20000, 'text/html', BAIDU_UA);
  if (!response.ok) return [];
  return parseBing(await response.text());
}

async function searchBaidu(query, limit) {
  const merged = await baiduPage(query, limit);
  const resolved0 = merged;
  const top = merged.slice(0, limit);
  const note = resolved0.length ? '' : '百度这次没有返回结果（可能触发了验证页），稍后重试通常可以。';
  const resolved = await Promise.all(top.map((item) => (
    item.host === 'www.baidu.com' || item.host === 'baidu.com'
      ? resolveTarget(item.pageUrl).then((destination) => ({ ...item, pageUrl: destination.url, host: destination.host }))
      : Promise.resolve(item)
  )));
  // Only a link that already names a file can be downloaded without visiting a page.
  const items = resolved.map((item) => ({ ...item, downloadable: isFileUrl(item.pageUrl), platform: platformOf(item.pageUrl) }));
  items.note = note;
  return items;
}


/* --------------------------------------------------------------- files */

const FILE_EXT = /\.(epub|txt)(?:[?#]|$)/i;

function isFileUrl(url) {
  try { return FILE_EXT.test(new URL(url).pathname + new URL(url).search); } catch (error) { return false; }
}

function absolute(base, href) {
  try { return new URL(href, base).toString(); } catch (error) { return ''; }
}

/** Collect file links a page exposes, preferring the page's own host. */
function fileLinksFrom(html, pageUrl) {
  const pageHost = hostOf(pageUrl);
  const found = [];
  const seen = new Set();
  const pattern = /(?:href|src|data-url|data-href)\s*=\s*["']([^"']+)["']/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const raw = match[1].replace(/&amp;/g, '&');
    if (!FILE_EXT.test(raw)) continue;
    const url = absolute(pageUrl, raw);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    found.push({ url, sameHost: hostOf(url) === pageHost });
  }
  found.sort((left, right) => Number(right.sameHost) - Number(left.sameHost));
  return found.slice(0, 8);
}

/** Gitee/GitHub blob links expose the raw bytes at a sibling path. */
function rawVariants(url) {
  const out = [];
  try {
    const parsed = new URL(url);
    if (parsed.host === 'github.com' && parsed.pathname.includes('/blob/')) {
      out.push('https://raw.githubusercontent.com' + parsed.pathname.replace('/blob/', '/') + parsed.search);
    }
    if (parsed.host === 'gitee.com' && parsed.pathname.includes('/blob/')) {
      out.push('https://gitee.com' + parsed.pathname.replace('/blob/', '/raw/') + parsed.search);
    }
    if (parsed.host === 'gitee.com' && !parsed.pathname.includes('/raw/') && parsed.pathname.includes('/src/')) {
      out.push('https://gitee.com' + parsed.pathname.replace('/src/', '/raw/') + parsed.search);
    }
  } catch (error) { /* ignore */ }
  return out;
}

async function fetchFile(url) {
  const response = await fetchWithTimeout(url, 25000);
  if (!response.ok) return { error: 'HTTP ' + response.status };
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length) return { error: 'empty response' };
  if (bytes.length > MAX_BYTES) return { error: 'file too large' };
  const isEpub = looksLikeEpub(bytes);
  const type = response.headers.get('content-type') || '';
  if (!isEpub && !/^text\/plain|^application\/octet-stream/i.test(type)) return { error: 'not a file (' + type + ')' };
  return { bytes, isEpub, finalUrl: response.url || url, type };
}



/* -------------------------------------------------------------- platforms */

/** Domestic reading platforms recognised in results, longest match first. */
const PLATFORMS = [
  ['weread.qq.com', '微信读书'],
  ['book.douban.com', '豆瓣读书'],
  ['qidian.com', '起点中文网'],
  ['zongheng.com', '纵横中文网'],
  ['17k.com', '17K小说网'],
  ['jjwxc.net', '晋江文学城'],
  ['fanqienovel.com', '番茄小说'],
  ['qimao.com', '七猫免费小说'],
  ['hongxiu.com', '红袖读书'],
  ['xxsy.net', '潇湘书院'],
  ['ciweimao.com', '刺猬猫'],
  ['migu.cn', '咪咕阅读'],
  ['zhangyue.com', '掌阅'],
  ['qq.com', 'QQ阅读'],
  ['tadu.com', '塔读文学'],
];

function platformOf(url) {
  const host = hostOf(url);
  if (!host) return '';
  const hit = PLATFORMS.find(([domain]) => host === domain || host.endsWith('.' + domain) || host.endsWith(domain));
  return hit ? hit[1] : '';
}

/** WeChat Reading exposes a public JSON search; results are metadata plus a deepLink. */

/** Douban's suggestion endpoint answers a catalogue look-up without a login. */

/** Questions, encyclopaedias and social posts rarely carry readable prose. */
const NOVEL_HINT = /(小说|章节|目录|全集|全文|在线阅读|免费阅读|txt|epub|完本|连载|最新章节)/i;
const TALK_HOST = /(baike|zhidao|zhihu|weibo|tieba|douban\.com\/subject_search|wikipedia)/i;

function rankOf(item, query) {
  let score = 0;
  const haystack = (item.title || '') + ' ' + (item.snippet || '') + ' ' + (item.pageUrl || '');
  if (NOVEL_HINT.test(haystack)) score += 40;
  if (item.platform) score += 25;
  if (TALK_HOST.test(item.pageUrl || '')) score -= 30;
  if (/第[0-9一二三四五六七八九十]{1,6}[章节]/.test(haystack)) score += 10;
  if ((item.title || '').includes(query)) score += 15;
  if (item.downloadable) score += 30;
  return score;
}

function rankResults(results, query, limit) {
  const seen = new Set();
  const unique = [];
  for (const item of results) {
    const key = (item.pageUrl || '') + '|' + (item.title || '');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...item, rank: rankOf(item, query) });
  }
  unique.sort((left, right) => right.rank - left.rank);
  return unique.slice(0, Math.max(10, limit));
}

/* ---------------------------------------------------------------- extract */

const NOISE = /(广告|下载|目录|上一章|下一章|上一页|下一页|上一节|下一节|登录|注册|收藏|推荐|版权|声明|微信|公众号|APP|app|https?:\/\/|www\.|返回|首页|排行|书架|投票|评论|报错|字体|字号|颜色|背景)/i;

function decodeHtml(bytes, contentType) {
  const head = Buffer.from(bytes.slice(0, 2048)).toString('latin1');
  const metaCharset = /charset\s*=\s*["']?([\w-]+)/i.exec(String(contentType || '')) ||
    /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head);
  const name = metaCharset ? metaCharset[1].toLowerCase() : 'utf-8';
  const candidates = /gb2312|gbk|gb18030/.test(name) ? ['gb18030', 'gbk', 'utf-8'] : [name, 'utf-8'];
  for (const encoding of candidates) {
    try { return new TextDecoder(encoding).decode(bytes); } catch (error) { /* next */ }
  }
  return decodeHtmlFallback(bytes);
}

function decodeHtmlFallback(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (error) { return new TextDecoder('utf-8').decode(bytes); }
}

function entities(text) {
  return String(text)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (all, code) => String.fromCharCode(Number(code)));
}

function pageTitle(html) {
  const h1 = /<h1[^>]*>([\s\S]{0,200}?)<\/h1>/i.exec(html);
  if (h1) {
    const text = entities(stripTags(h1[1])).replace(/\s+/g, ' ').trim();
    if (text) return text.slice(0, 80);
  }
  const title = /<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(html);
  return title ? entities(stripTags(title[1])).replace(/\s+/g, ' ').trim().slice(0, 80) : '';
}

/**
 * Turn one page into readable text. Sites differ wildly, so this strips the
 * chrome, keeps line-grained text and drops navigation/广告 lines.
 */
function extractPage(html, pageUrl) {
  const title = pageTitle(html);
  let body = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(nav|header|footer|aside|form|select)[\s\S]*?<\/\1>/gi, ' ');

  // Prefer an obvious reading container when the page offers one.
  const container = /<(div|article|section|td)[^>]*(?:id|class)\s*=\s*["'][^"']*(?:content|article|chapter|read|txt|text|book)[^"']*["'][^>]*>/i.exec(body);
  if (container) {
    const rest = body.slice(container.index);
    if (rest.length > 1500) body = rest;
  }

  const nextAnchor = /<a[^>]+href=["']([^"']+)["'][^>]*>\s*(?:下一[章页节篇]|next)[^<]*<\/a>/i.exec(body);
  const next = nextAnchor ? absolute(pageUrl, nextAnchor[1]) : '';

  // A 目录 page lists chapters instead of prose: keep a bounded list to follow.
  const chapters = [];
  const linkPattern = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]{0,80}?)<\/a>/gi;
  let link;
  while ((link = linkPattern.exec(body)) !== null && chapters.length < 12) {
    const label = entities(stripTags(link[2])).replace(/\s+/g, ' ').trim();
    if (!/第[0-9一二三四五六七八九十百千零两]{1,8}[章节回]/.test(label)) continue;
    const url = absolute(pageUrl, link[1]);
    if (!url || hostOf(url) !== hostOf(pageUrl)) continue;
    if (!chapters.includes(url)) chapters.push(url);
  }

  const text = entities(
    body
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|dd)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((line) => line.length >= 12 && !NOISE.test(line))
    .filter((line) => {
      const cjk = (line.match(/[\u4e00-\u9fff]/g) || []).length;
      return cjk >= 6 || line.split(' ').length >= 6;
    });

  return {
    title,
    text: text.join('\n'),
    next: next && hostOf(next) === hostOf(pageUrl) ? next : '',
    chapters,
  };
}

function looksLikeArticleText(text) {
  if (!text) return false;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return text.length >= 400 && (cjk >= 200 || text.split(/\s+/).length >= 120);
}


async function fetchPage(target) {
  const response = await fetchWithTimeout(target, 20000, 'text/html,application/xhtml+xml', BAIDU_UA);
  if (!response.ok) {
    const error = new Error('HTTP ' + response.status);
    error.status = response.status;
    throw error;
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 6 * 1024 * 1024) throw new Error('page too large');
  const html = decodeHtml(bytes, response.headers.get('content-type'));
  return { html, url: response.url || target };
}

/** A 目录 page lists its chapters; keep the labels so each becomes a heading. */
function chapterLinks(html, pageUrl) {
  const out = [];
  const pattern = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]{0,80}?)<\/a>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null && out.length < 400) {
    const label = entities(stripTags(match[2])).replace(/\s+/g, ' ').trim();
    if (!label || label.length > 60) continue;
    if (!/第[0-9一二三四五六七八九十百千零两]{1,8}[章节回]/.test(label)) continue;
    const url = absolute(pageUrl, match[1]);
    if (!url || hostOf(url) !== hostOf(pageUrl)) continue;
    if (out.some((item) => item.url === url)) continue;
    out.push({ url, label });
  }
  return out;
}

/**
 * Collect a book from a site the user points at: a chapter page walks "下一章",
 * a 目录 page walks its chapter links. Requests are spaced out, the chapter count
 * and the total size are capped, and a few failures are tolerated before stopping.
 */

async function handleExtract(request) {
  const url = new URL(request.url);
  const target = url.searchParams.get('u') || '';
  const maxPages = Math.min(40, Math.max(1, Number(url.searchParams.get('pages')) || 12));
  let parsed;
  try { parsed = new URL(target); } catch (error) { return errorResponse(400, 'bad url'); }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return errorResponse(403, 'protocol not allowed');
  if (isPrivateHost(parsed.hostname)) return errorResponse(403, 'host not allowed');

  let entry;
  try {
    entry = await fetchPage(parsed.toString());
  } catch (error) {
    return jsonResponse({ error: (error && error.message) || 'page fetch failed' }, 404);
  }

  const first = extractPage(entry.html, entry.url);
  const links = chapterLinks(entry.html, entry.url);
  const chapters = [];
  const totalChars = () => chapters.reduce((sum, item) => sum + item.text.length, 0);
  const LIMIT = 1500 * 1024;
  let truncated = false;
  let failures = 0;

  if (links.length >= 3) {
    // 目录 page: the entry page itself usually adds nothing worth keeping.
    if (first.text.length >= 1200) chapters.push({ title: first.title || '', text: first.text });
    for (const link of links.slice(0, maxPages)) {
      if (totalChars() > LIMIT) { truncated = true; break; }
      await new Promise((done) => setTimeout(done, 350));
      try {
        const page = await fetchPage(link.url);
        const content = extractPage(page.html, page.url);
        if (!content.text || content.text.length < 200) { failures += 1; } else {
          failures = 0;
          chapters.push({ title: link.label || content.title, text: content.text });
        }
      } catch (error) {
        failures += 1;
      }
      if (failures >= 3) { truncated = true; break; }
    }
  } else {
    // A chapter page: follow "下一章" while it stays on the same host.
    let current = entry.url;
    let html = entry.html;
    const seen = new Set();
    for (let hop = 0; hop < maxPages && current && !seen.has(current); hop += 1) {
      seen.add(current);
      const content = extractPage(html, current);
      if (content.text) chapters.push({ title: content.title || '', text: content.text });
      if (totalChars() > LIMIT) { truncated = true; break; }
      const next = content.next;
      if (!next) break;
      await new Promise((done) => setTimeout(done, 350));
      try {
        const page = await fetchPage(next);
        html = page.html;
        current = page.url;
      } catch (error) {
        break;
      }
    }
  }

  if (!chapters.length) return jsonResponse({ error: 'this page has no article-sized text' }, 404);
  const text = chapters
    .map((chapter, index) => {
      const heading = chapter.title ? (index === 0 ? '' : chapter.title + '\n\n') : '';
      return heading + chapter.text;
    })
    .join('\n\n');
  if (!looksLikeArticleText(text)) return jsonResponse({ error: 'this page has no article-sized text', pages: chapters.length }, 404);

  return jsonResponse({
    title: (links.length >= 3 ? (first.title || '') : chapters[0].title) || parsed.host,
    text,
    pages: chapters.length,
    chars: text.length,
    truncated,
    sourceUrl: parsed.toString(),
    chapters: chapters.map((chapter) => ({ title: chapter.title, chars: chapter.text.length })),
  });
}

/* ------------------------------------------------------------------ routes */





async function handleSearch(request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim();
  const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit')) || 20));
  if (!query) return jsonResponse({ source: 'baidu', results: [] });
  try {
    let results = await searchBaidu(query, limit).catch(() => []);
    let note = '';
    if (!results.length) {
      const bing = await searchBing(query, limit).catch(() => []);
      if (bing.length) {
        results = bing.map((item) => ({ ...item, downloadable: isFileUrl(item.pageUrl), platform: platformOf(item.pageUrl) }));
        note = '百度这次没有返回结果，以下结果来自必应';
      } else {
        note = '百度和必应这次都没有返回结果，稍后重试通常可以。';
      }
    }
    return jsonResponse({ source: 'baidu', results: rankResults(results, query, limit), note });
  } catch (error) {
    return errorResponse(502, (error && error.message) || 'search failed');
  }
}

function looksLikeEpub(bytes) {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function isPrivateHost(name) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|::1|\[::1\])/i.test(name);
}

async function handleDownload(request) {
  const url = new URL(request.url);
  const target = url.searchParams.get('u') || '';
  let parsed;
  try { parsed = new URL(target); } catch (error) { return errorResponse(400, 'bad url'); }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return errorResponse(403, 'protocol not allowed');
  if (isPrivateHost(parsed.hostname)) return errorResponse(403, 'host not allowed');

  const tried = [];
  const attempt = async (candidate) => {
    tried.push(candidate);
    try {
      const result = await fetchFile(candidate);
      if (result.bytes) return result;
      tried[tried.length - 1] = candidate + ' · ' + result.error;
      return null;
    } catch (error) {
      tried[tried.length - 1] = candidate + ' · ' + ((error && error.message) || 'failed');
      return null;
    }
  };

  // A link that already names a file, plus its raw variants (Gitee/GitHub), wins directly.
  if (isFileUrl(parsed.toString())) {
    for (const candidate of [parsed.toString(), ...rawVariants(parsed.toString())]) {
      const hit = await attempt(candidate);
      if (hit) return fileResponse(hit);
    }
  } else {
    // Otherwise read the page once and try the file links it exposes.
    let html = '';
    try {
      const page = await fetchWithTimeout(parsed.toString(), 20000, 'text/html,application/xhtml+xml', BAIDU_UA);
      if (page.ok) html = await page.text();
    } catch (error) { /* fall through to the report below */ }
    const links = html ? fileLinksFrom(html, parsed.toString()) : [];
    const ordered = [];
    for (const link of links) {
      ordered.push(link.url, ...rawVariants(link.url));
    }
    for (const candidate of ordered.slice(0, 6)) {
      const hit = await attempt(candidate);
      if (hit) return fileResponse(hit);
    }
    return jsonResponse({
      error: links.length ? 'file links did not return a file' : 'no file on this page',
      pageUrl: parsed.toString(),
      candidates: links.slice(0, 5).map((link) => link.url),
      attempts: tried.slice(0, 3),
    }, 404);
  }

  return jsonResponse({ error: 'no downloadable file', attempts: tried.slice(0, 3) }, 404);
}

function fileResponse(hit) {
  const nameFromUrl = decodeURIComponent(new URL(hit.finalUrl).pathname.split('/').pop() || 'book');
  const name = nameFromUrl.replace(/\.[a-z0-9]+$/i, '') + (hit.isEpub ? '.epub' : '.txt');
  return new Response(hit.bytes, {
    status: 200,
    headers: {
      'content-type': hit.isEpub ? 'application/epub+zip' : 'text/plain; charset=utf-8',
      'content-length': String(hit.bytes.length),
      'cache-control': 'no-store',
      'x-ebook-name': encodeURIComponent(name),
      'x-ebook-source': hit.finalUrl,
    },
  });
}

/* ------------------------------------------------------------------- entry */

/** The HTTP carrier is a hard dependency: without it this bundle has no routes. */
export const inject = ['webServer'];

export function apply(ctx) {
  const server = ctx.webServer || (typeof ctx.get === 'function' ? ctx.get('webServer') : null);
  if (!server || typeof server.register !== 'function') return;

  ctx.effect(() => server.register({
    kind: 'prefix',
    path: '/ebook-api',
    auth: 'required',
    resource: async (request) => {
      const path = new URL(request.url).pathname;
      if (request.method !== 'GET') return errorResponse(405, 'method not allowed');
      if (path === '/ebook-api/search') return handleSearch(request);
      if (path === '/ebook-api/download') return handleDownload(request);
      if (path === '/ebook-api/extract') return handleExtract(request);
      return errorResponse(404, 'not found');
    },
  }), 'ebook-reader: http routes');
}
