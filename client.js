/**
 * Ebook reader — Client half.
 *
 * Two seats: a book control in the Session header utilities, and a docked tab in
 * the right sidebar (`ctx.sidebarRight`) so a book and the conversation share the
 * screen. Books are parsed in this browser: an EPUB
 * is a ZIP archive read with the platform's own DecompressionStream, so no
 * third-party parser or network access is involved. Files stay in IndexedDB and
 * reading positions in localStorage.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-ebook-reader',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'ebook-reader';
    /** Sidebar-right tab type: the page kind this plugin opens and the body cell it renders. */
    const TAB_KIND = 'ebook-reader';
    const TAB_ID = '@local/dsh-ebook-reader/tab';
    const PREFS_KEY = 'dsh-ebook-reader:prefs';
    const PROGRESS_KEY = 'dsh-ebook-reader:progress';
    const DB_NAME = 'dsh-ebook-reader';

    /* ------------------------------------------------------------------ i18n */

    const DICTS = {
      en: {
        open: 'Ebook reader',
        title: 'Ebook reader',
        add: 'Add ebook',
        library: 'Library',
        empty: 'Your shelf is empty',
        emptyHint: 'Add an EPUB, TXT or Markdown file. It is kept in this browser, on this machine.',
        dropHint: 'Drop an EPUB or TXT file here',
        contents: 'Contents',
        closeContents: 'Close contents',
        prev: 'Previous chapter',
        next: 'Next chapter',
        close: 'Close',
        closeReaderTab: 'Close reader',
        remove: 'Remove',
        fontSize: 'Text size',
        loading: 'Opening…',
        error: 'This file could not be opened',
        unsupported: 'Choose an EPUB, TXT or Markdown file.',
        noChapters: 'This book has no readable chapters.',
        chapterLabel: 'Chapter {number}',
        percentRead: '{percent}% read',
        resume: 'Resume where you stopped',
        removeConfirm: 'Remove this book from the shelf?',
        chapters: 'chapters',
        shelfSummary: '{count} books · stored on this device',
        resumedHint: 'Continued from where you stopped',
        storageError: 'This browser storage is unavailable, so the shelf cannot be read.',
        search: 'Search',
        searchPlaceholder: 'Title or author',
        searching: 'Searching…',
        noResults: 'Nothing found',
        download: 'Download',
        openSource: 'Open page',
        backToShelf: 'Back to shelf',
        resultsCount: '{count} results',
        find: 'Find in chapter',
        findPlaceholder: 'Find in this chapter',
        findNext: 'Next match',
        findPrev: 'Previous match',
        matches: '{index}/{count}',
        noMatches: 'No match',
        downloadFailed: 'Download failed',
        extract: 'Grab text',
        extractFailed: 'Could not read this page',
        extractEmpty: 'This page has no readable text',
        importOpen: 'Import URL',
        importPlaceholder: 'Paste a table-of-contents or chapter URL',
        importStart: 'Import',
        importing: 'Collecting chapters…',
        importedCount: 'Collected {count} chapters',
      },
      zh: {
        open: '电子书阅读',
        title: '电子书阅读',
        add: '添加电子书',
        library: '书架',
        empty: '书架还是空的',
        emptyHint: '添加 EPUB、TXT 或 Markdown 文件，书会保存在这台机器的浏览器里。',
        dropHint: '把 EPUB 或 TXT 文件拖到这里',
        contents: '目录',
        closeContents: '关闭目录',
        prev: '上一章',
        next: '下一章',
        close: '关闭',
        closeReaderTab: '关闭阅读',
        remove: '移除',
        fontSize: '字号',
        loading: '正在打开…',
        error: '这个文件打不开',
        unsupported: '请选择 EPUB、TXT 或 Markdown 文件。',
        noChapters: '这本书没有可显示的章节。',
        chapterLabel: '第 {number} 章',
        percentRead: '已读 {percent}%',
        resume: '回到上次阅读位置',
        removeConfirm: '把这本书从书架移除？',
        chapters: '章',
        shelfSummary: '{count} 本 · 存于本机',
        resumedHint: '已回到上次阅读位置',
        storageError: '这个浏览器的本地存储不可用，读不到书架。',
        search: '搜索',
        searchPlaceholder: '书名或作者',
        searching: '搜索中…',
        noResults: '没有找到结果',
        download: '下载',
        openSource: '打开页面',
        backToShelf: '返回书架',
        resultsCount: '{count} 条结果',
        find: '章内查找',
        findPlaceholder: '在本章内查找',
        findNext: '下一个',
        findPrev: '上一个',
        matches: '{index}/{count}',
        noMatches: '无匹配',
        downloadFailed: '下载失败',
        extract: '抓取正文',
        extractFailed: '抓取失败',
        extractEmpty: '这个页面没有可读正文',
        importOpen: '从网址导入',
        importPlaceholder: '粘贴目录页或章节页网址',
        importStart: '导入',
        importing: '正在抓取章节…',
        importedCount: '已抓取 {count} 章',
      },
    };

    /** Translate function supplied by the Client locale service, replaced in apply. */
    const translateRef = { current: makeFallbackTranslate() };

    function makeFallbackTranslate() {
      const dict = DICTS.zh;
      return function fallback(key, params) {
        let text = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
        if (params) {
          text = text.replace(/\{(\w+)\}/g, (all, name) => (
            Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : all
          ));
        }
        return text;
      };
    }

    /** Locale translate, with named placeholders filled even if the host already did. */
    function t(key, params) {
      const translate = translateRef.current;
      let text;
      try {
        text = translate(key, params);
      } catch (error) {
        text = makeFallbackTranslate()(key, params);
      }
      if (typeof text !== 'string') text = String(key);
      if (params && text.indexOf('{') >= 0) {
        text = text.replace(/\{(\w+)\}/g, (all, name) => (
          Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : all
        ));
      }
      return text;
    }

    function useTranslate() {
      const [, bump] = React.useState(0);
      React.useEffect(() => {
        const locale = localeRef.current;
        if (!locale || typeof locale.subscribe !== 'function') return undefined;
        return locale.subscribe(() => bump((value) => value + 1));
      }, []);
      return t;
    }

    const localeRef = { current: null };
    /** `ctx.sidebarRight`, installed by apply: the tab controller for opens and closes. */
    const sidebarRef = { current: null };
    /** The plugin context, kept so services can be resolved at click time. */
    const ctxRef = { current: null };
    /** Disposer of the sidebar tab type, registered lazily once its service exists. */
    let tabTypeDisposer = null;

    /* ----------------------------------------------------------------- store */

    function readPrefs() {
      const prefs = { fontSize: 19, lineHeight: 1.85 };
      try {
        const raw = window.localStorage.getItem(PREFS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Number.isFinite(parsed.fontSize)) prefs.fontSize = clamp(parsed.fontSize, 14, 34);
          if (parsed && Number.isFinite(parsed.lineHeight)) prefs.lineHeight = clamp(parsed.lineHeight, 1.3, 2.6);
        }
      } catch (error) { /* storage may be unavailable */ }
      return prefs;
    }

    function writePrefs(prefs) {
      try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (error) { /* ignore */ }
    }

    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value));
    }

    function readProgressMap() {
      try {
        const raw = window.localStorage.getItem(PROGRESS_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch (error) {
        return {};
      }
    }

    function writeProgress(bookId, chapter, ratio) {
      if (!bookId) return;
      const map = readProgressMap();
      map[bookId] = { chapter, ratio, at: Date.now() };
      try { window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(map)); } catch (error) { /* ignore */ }
    }

    function progressOf(bookId) {
      const entry = readProgressMap()[bookId];
      if (!entry || typeof entry !== 'object') return null;
      return {
        chapter: Number.isFinite(entry.chapter) ? entry.chapter : 0,
        ratio: Number.isFinite(entry.ratio) ? clamp(entry.ratio, 0, 1) : 0,
      };
    }

    let snapshot = {
      view: 'library',
      busy: false,
      error: '',
      book: null,
      bookId: '',
      chapterIndex: 0,
      content: null,
      percent: 0,
      resumed: false,
      library: [],
      query: '',
      searching: false,
      searchResults: null,
      searchNote: '',
      findOpen: false,
      findQuery: '',
      findActive: 0,
      findCount: 0,
      importOpen: false,
      importUrl: '',
      importing: false,
      notice: '',
      searchTotal: 0,
      libraryLoaded: false,
      prefsLoaded: false,
      fontSize: 19,
      lineHeight: 1.85,
      tocOpen: false,
      dragging: false,
    };

    const listeners = new Set();

    function setState(patch) {
      snapshot = { ...snapshot, ...patch };
      for (const listener of Array.from(listeners)) {
        try { listener(); } catch (error) { /* a listener must not break others */ }
      }
    }

    function subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }

    function getSnapshot() {
      return snapshot;
    }

    function useStore() {
      if (typeof React.useSyncExternalStore === 'function') {
        return React.useSyncExternalStore(subscribe, getSnapshot);
      }
      const [, bump] = React.useState(0);
      React.useEffect(() => subscribe(() => bump((value) => value + 1)), []);
      return snapshot;
    }

    /* ------------------------------------------------------- browser storage */

    let dbPromise = null;

    function openDb() {
      if (!dbPromise) {
        dbPromise = new Promise((resolve, reject) => {
          if (!window.indexedDB) { reject(new Error('IndexedDB is unavailable')); return; }
          const request = window.indexedDB.open(DB_NAME, 1);
          request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains('books')) database.createObjectStore('books');
            if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta');
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error || new Error('IndexedDB failed'));
        });
      }
      return dbPromise;
    }

    function withStores(stores, mode, work) {
      return openDb().then((database) => new Promise((resolve, reject) => {
        const transaction = database.transaction(stores, mode);
        const handles = {};
        for (const name of stores) handles[name] = transaction.objectStore(name);
        let request;
        try { request = work(handles); } catch (error) { reject(error); return; }
        transaction.oncomplete = () => resolve(request ? request.result : undefined);
        transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed'));
        transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
      }));
    }

    function listLibrary() {
      return withStores(['meta'], 'readonly', (stores) => stores.meta.getAll()).then((rows) => (
        Array.isArray(rows) ? rows : []
      ));
    }

    function readBookData(bookId) {
      return withStores(['books'], 'readonly', (stores) => stores.books.get(bookId));
    }

    function saveBook(record, buffer) {
      return withStores(['books', 'meta'], 'readwrite', (stores) => {
        stores.books.put(buffer, record.id);
        stores.meta.put(record, record.id);
        return stores.meta.get(record.id);
      });
    }

    function updateBookMeta(record) {
      return withStores(['meta'], 'readwrite', (stores) => {
        stores.meta.put(record, record.id);
        return stores.meta.get(record.id);
      });
    }

    function deleteBook(bookId) {
      return withStores(['books', 'meta'], 'readwrite', (stores) => {
        stores.books.delete(bookId);
        stores.meta.delete(bookId);
        return stores.meta.get(bookId);
      });
    }

    /* ------------------------------------------------------------------- zip */

    function decodeUtf8(bytes) {
      return new TextDecoder('utf-8').decode(bytes);
    }

    function openZip(buffer) {
      const bytes = new Uint8Array(buffer);
      const view = new DataView(buffer);
      const EOCD = 0x06054b50;
      const CEN = 0x02014b50;
      const LOC = 0x04034b50;
      let eocd = -1;
      const floor = Math.max(0, bytes.length - (0xffff + 22));
      for (let cursor = bytes.length - 22; cursor >= floor; cursor -= 1) {
        if (view.getUint32(cursor, true) === EOCD) { eocd = cursor; break; }
      }
      if (eocd < 0) throw new Error('not a ZIP archive');
      const total = view.getUint16(eocd + 10, true);
      const directoryOffset = view.getUint32(eocd + 16, true);
      const files = new Map();
      let pointer = directoryOffset;
      for (let index = 0; index < total; index += 1) {
        if (pointer + 46 > bytes.length || view.getUint32(pointer, true) !== CEN) break;
        const method = view.getUint16(pointer + 10, true);
        const compressedSize = view.getUint32(pointer + 20, true);
        const size = view.getUint32(pointer + 24, true);
        const nameLength = view.getUint16(pointer + 28, true);
        const extraLength = view.getUint16(pointer + 30, true);
        const commentLength = view.getUint16(pointer + 32, true);
        const offset = view.getUint32(pointer + 42, true);
        const name = decodeUtf8(bytes.subarray(pointer + 46, pointer + 46 + nameLength));
        files.set(name, { method, compressedSize, size, offset });
        pointer += 46 + nameLength + extraLength + commentLength;
      }

      async function bytesOf(name) {
        const entry = files.get(name);
        if (!entry) return null;
        const local = entry.offset;
        if (local + 30 > bytes.length || view.getUint32(local, true) !== LOC) return null;
        const nameLength = view.getUint16(local + 26, true);
        const extraLength = view.getUint16(local + 28, true);
        const start = local + 30 + nameLength + extraLength;
        const raw = bytes.subarray(start, start + entry.compressedSize);
        if (entry.method === 0) return raw.slice();
        if (entry.method !== 8) throw new Error('unsupported ZIP compression');
        if (typeof window.DecompressionStream !== 'function') {
          throw new Error('this browser cannot decompress EPUB entries');
        }
        const stream = new Blob([raw.slice()]).stream().pipeThrough(new window.DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      }

      async function textOf(name) {
        const data = await bytesOf(name);
        return data === null ? null : decodeUtf8(data);
      }

      return { files, bytesOf, textOf };
    }

    /* ------------------------------------------------------------------ epub */

    function parseMarkup(text) {
      const xhtml = new DOMParser().parseFromString(text, 'application/xhtml+xml');
      if (xhtml && xhtml.getElementsByTagName('parsererror').length === 0) return xhtml;
      return new DOMParser().parseFromString(text, 'text/html');
    }

    function resolvePath(base, relative) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(relative)) return relative;
      let clean = relative.split('#')[0];
      try { clean = decodeURIComponent(clean); } catch (error) { /* keep raw */ }
      const baseDir = base.slice(0, base.lastIndexOf('/') + 1);
      const stack = [];
      for (const segment of (clean.startsWith('/') ? clean.slice(1) : baseDir + clean).split('/')) {
        if (!segment || segment === '.') continue;
        if (segment === '..') stack.pop();
        else stack.push(segment);
      }
      return stack.join('/');
    }

    const IMAGE_TYPES = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
      avif: 'image/avif',
    };

    function mimeOf(path) {
      const match = /\.([a-z0-9]+)$/i.exec(path || '');
      return (match && IMAGE_TYPES[match[1].toLowerCase()]) || 'application/octet-stream';
    }

    let objectUrls = [];

    function releaseObjectUrls() {
      for (const url of objectUrls) {
        try { URL.revokeObjectURL(url); } catch (error) { /* ignore */ }
      }
      objectUrls = [];
    }

    async function inlineImages(root, chapterPath, zip) {
      const nodes = Array.from(root.querySelectorAll('img, image'));
      for (const node of nodes) {
        const source = node.getAttribute('src') || node.getAttribute('xlink:href') || node.getAttribute('href');
        if (!source) { node.remove(); continue; }
        const path = resolvePath(chapterPath, source);
        let data = null;
        try { data = await zip.bytesOf(path); } catch (error) { data = null; }
        if (!data) { node.remove(); continue; }
        const url = URL.createObjectURL(new Blob([data], { type: mimeOf(path) }));
        objectUrls.push(url);
        if (node.tagName.toLowerCase() === 'image') {
          const replacement = node.ownerDocument.createElement('img');
          replacement.setAttribute('src', url);
          replacement.setAttribute('alt', node.getAttribute('alt') || '');
          if (node.parentNode) node.parentNode.replaceChild(replacement, node);
        } else {
          node.setAttribute('src', url);
        }
      }
    }

    async function parseEpub(buffer) {
      const zip = openZip(buffer);
      let opfPath = '';
      const containerText = await zip.textOf('META-INF/container.xml');
      if (containerText) {
        const container = parseMarkup(containerText);
        const rootfile = container.getElementsByTagName('rootfile')[0];
        if (rootfile) opfPath = rootfile.getAttribute('full-path') || '';
      }
      if (!opfPath) {
        const guess = Array.from(zip.files.keys()).find((name) => /\.opf$/i.test(name));
        if (!guess) throw new Error('missing package document');
        opfPath = guess;
      }
      const opfText = await zip.textOf(opfPath);
      if (!opfText) throw new Error('missing package document');
      const opf = parseMarkup(opfText);

      const meta = (tag) => {
        const node = opf.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', tag)[0]
          || opf.getElementsByTagName('dc:' + tag)[0];
        return node ? (node.textContent || '').trim() : '';
      };

      const manifest = new Map();
      for (const item of Array.from(opf.getElementsByTagName('item'))) {
        const id = item.getAttribute('id');
        const href = item.getAttribute('href');
        if (!id || !href) continue;
        manifest.set(id, {
          href: resolvePath(opfPath, href),
          type: (item.getAttribute('media-type') || '').toLowerCase(),
          properties: item.getAttribute('properties') || '',
        });
      }

      const spine = opf.getElementsByTagName('spine')[0] || null;
      const spineTocId = spine ? (spine.getAttribute('toc') || '') : '';
      const order = [];
      if (spine) {
        for (const itemref of Array.from(spine.getElementsByTagName('itemref'))) {
          const idref = itemref.getAttribute('idref');
          const item = idref ? manifest.get(idref) : null;
          if (!item) continue;
          if (!/xhtml|html/.test(item.type) && !/\.x?html?$/i.test(item.href)) continue;
          order.push(item.href);
        }
      }
      if (!order.length) throw new Error('empty spine');

      const titles = new Map();
      const navItem = Array.from(manifest.values()).find((item) => /\bnav\b/.test(item.properties));
      if (navItem) {
        const navText = await zip.textOf(navItem.href);
        if (navText) {
          const navDoc = parseMarkup(navText);
          let links = [];
          for (const nav of Array.from(navDoc.getElementsByTagName('nav'))) {
            const type = nav.getAttribute('epub:type')
              || nav.getAttributeNS('http://www.idpf.org/2007/ops', 'type')
              || '';
            if (!type || /\btoc\b/.test(type)) {
              links = Array.from(nav.getElementsByTagName('a'));
              break;
            }
          }
          if (!links.length) links = Array.from(navDoc.getElementsByTagName('a'));
          for (const link of links) {
            const href = link.getAttribute('href');
            if (!href) continue;
            const key = resolvePath(navItem.href, href);
            const label = (link.textContent || '').trim().replace(/\s+/g, ' ');
            if (key && label && !titles.has(key)) titles.set(key, label);
          }
        }
      }
      if (!titles.size && spineTocId && manifest.get(spineTocId)) {
        const ncxPath = manifest.get(spineTocId).href;
        const ncxText = await zip.textOf(ncxPath);
        if (ncxText) {
          const ncx = parseMarkup(ncxText);
          for (const navPoint of Array.from(ncx.getElementsByTagName('navPoint'))) {
            const label = navPoint.getElementsByTagName('navLabel')[0];
            const content = navPoint.getElementsByTagName('content')[0];
            if (!label || !content) continue;
            const href = content.getAttribute('src');
            if (!href) continue;
            const key = resolvePath(ncxPath, href);
            const text = (label.textContent || '').trim().replace(/\s+/g, ' ');
            if (key && text && !titles.has(key)) titles.set(key, text);
          }
        }
      }

      const chapters = order.map((href) => ({ href, title: titles.get(href) || '' }));

      return {
        kind: 'epub',
        title: meta('title'),
        author: meta('creator'),
        chapters,
        async load(index) {
          const chapter = chapters[index];
          const data = await zip.bytesOf(chapter.href);
          if (!data) throw new Error('missing chapter');
          const documentNode = parseMarkup(decodeUtf8(data));
          const body = documentNode.body || documentNode.documentElement;
          await inlineImages(body, chapter.href, zip);
          return convertChildren(body, { path: chapter.href, chapters });
        },
      };
    }

    /* ------------------------------------------------------------------ text */

    function decodeBookText(buffer) {
      const bytes = new Uint8Array(buffer);
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
      } catch (error) {
        for (const encoding of ['gb18030', 'gbk', 'big5']) {
          try { return new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/, ''); } catch (inner) { /* next */ }
        }
        return decodeUtf8(bytes).replace(/^\uFEFF/, '');
      }
    }

    /**
     * A heading line starts a chapter. No trailing word boundary: a CJK heading
     * character is not a `\w` character, so `\b` would never match after 章/节.
     */
    const CHAPTER_HEADING = /^\s*(第[0-9零一二三四五六七八九十百千两]{1,8}[章节回卷篇]|(?:Chapter|CHAPTER)\s+[0-9IVXLC]+)/;

    function splitTextChapters(text, name) {
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      const marks = [];
      lines.forEach((line, index) => {
        const trimmed = line.trim();
        if (trimmed && trimmed.length <= 40 && CHAPTER_HEADING.test(trimmed)) marks.push(index);
      });
      if (marks.length < 3) return [{ title: name, text }];
      const parts = [];
      const preamble = lines.slice(0, marks[0]).join('\n').trim();
      if (preamble) parts.push({ title: name, text: preamble });
      for (let cursor = 0; cursor < marks.length; cursor += 1) {
        const start = marks[cursor];
        const end = cursor + 1 < marks.length ? marks[cursor + 1] : lines.length;
        parts.push({ title: lines[start].trim(), text: lines.slice(start + 1, end).join('\n') });
      }
      return parts;
    }

    function textToNodes(text) {
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      const nodes = [];
      let key = 0;
      for (const raw of lines) {
        const line = raw.replace(/\s+$/, '');
        if (!line.trim()) continue;
        const heading = /^(#{1,6})\s+(.*)$/.exec(line);
        if (heading) {
          const level = Math.min(3, heading[1].length);
          nodes.push(h('h' + level, { key: key++, className: 'dseb-h' + level }, heading[2]));
          continue;
        }
        if (/^\s*>/.test(line)) {
          nodes.push(h('blockquote', { key: key++, className: 'dseb-blockquote' }, line.replace(/^\s*>\s?/, '')));
          continue;
        }
        nodes.push(h('p', { key: key++, className: 'dseb-p' }, line.trim()));
      }
      return nodes;
    }

    function parsePlainText(buffer, name) {
      const text = decodeBookText(buffer);
      const parts = splitTextChapters(text, name);
      const chapters = parts.map((part) => ({ title: part.title, href: null }));
      return {
        kind: 'text',
        title: name.replace(/\.[a-z0-9]+$/i, ''),
        author: '',
        chapters,
        async load(index) {
          return textToNodes(parts[index].text);
        },
      };
    }

    /* -------------------------------------------------------------- rendering */

    const SKIP_TAGS = new Set([
      'script', 'style', 'head', 'title', 'meta', 'link', 'noscript', 'template',
      'svg', 'iframe', 'object', 'embed', 'canvas', 'video', 'audio', 'form',
      'input', 'button', 'select', 'textarea',
    ]);

    const TAG_MAP = {
      p: 'p', div: 'div', section: 'div', article: 'div', header: 'div', footer: 'div',
      aside: 'div', nav: 'div', main: 'div', center: 'div', dl: 'div', dd: 'div',
      table: 'div', thead: 'div', tbody: 'div', tfoot: 'div', tr: 'div', td: 'div',
      caption: 'div', figure: 'figure', figcaption: 'figcaption',
      blockquote: 'blockquote', pre: 'pre', ul: 'ul', ol: 'ol', li: 'li',
      h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h5', h6: 'h6',
      em: 'em', i: 'em', strong: 'strong', b: 'strong', u: 'u', s: 's', del: 's',
      span: 'span', small: 'small', sup: 'sup', sub: 'sub', code: 'code', dt: 'strong',
    };

    /** Split one href into the file part and the fragment it points at. */
    function splitHref(href) {
      const hash = href.indexOf('#');
      if (hash < 0) return { file: href, anchor: '' };
      return { file: href.slice(0, hash), anchor: href.slice(hash + 1) };
    }

    /**
     * Resolve a link inside a chapter: an anchor in this chapter, a chapter of the
     * same book, or something outside the book.
     */
    function resolveLink(href, context) {
      if (!href) return null;
      if (/^(?:[a-z][a-z0-9+.-]*:)/i.test(href) && !/^\.?\.?\//.test(href)) {
        return { kind: 'external', href };
      }
      const { file, anchor } = splitHref(href);
      const chapters = context && context.chapters ? context.chapters : [];
      const current = context ? context.path : '';
      if (!file) return anchor ? { kind: 'anchor', anchor } : null;
      let path = '';
      try { path = resolvePath(current, file); } catch (error) { return null; }
      if (path === current) return anchor ? { kind: 'anchor', anchor } : null;
      const index = chapters.findIndex((chapter) => chapter.href === path);
      if (index < 0) return { kind: 'external', href: path };
      return { kind: 'chapter', index, anchor };
    }

    function convertChildren(node, context) {
      const out = [];
      const children = Array.from(node.childNodes || []);
      for (let index = 0; index < children.length; index += 1) {
        const converted = convertNode(children[index], index, context);
        if (converted !== null && converted !== undefined && converted !== '') out.push(converted);
      }
      return out;
    }

    function convertNode(node, key, context) {
      if (node.nodeType === 3) return node.nodeValue;
      if (node.nodeType !== 1) return null;
      const tag = (node.tagName || '').toLowerCase();
      if (!tag || SKIP_TAGS.has(tag)) return null;
      if (tag === 'br') return h('br', { key });
      if (tag === 'hr') return h('hr', { key, className: 'dseb-hr' });
      const id = node.getAttribute('id') || undefined;
      if (tag === 'img') {
        const src = node.getAttribute('src');
        if (!src) return null;
        return h('img', {
          key,
          src,
          alt: node.getAttribute('alt') || '',
          className: 'dseb-img',
          loading: 'lazy',
        });
      }
      if (tag === 'a') {
        const href = node.getAttribute('href') || '';
        const target = resolveLink(href, context);
        const children = convertChildren(node, context);
        if (!target) return h('span', { key, className: 'dseb-link' }, children);
        return h('span', {
          key,
          id,
          className: 'dseb-link' + (target.kind === 'external' ? ' is-external' : ''),
          role: 'button',
          tabIndex: 0,
          title: target.kind === 'external' ? href : '',
          onClick: () => followLink(target),
          onKeyDown: (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              followLink(target);
            }
          },
        }, children);
      }
      const mapped = TAG_MAP[tag];
      const children = convertChildren(node, context);
      if (!mapped) return h('span', { key, id }, children);
      return h(mapped, { key, id, className: 'dseb-' + mapped }, children);
    }

    /* ----------------------------------------------------------------- actions */

    let noticeTimer = 0;

    /** A short-lived status line, e.g. how many chapters a crawl kept. */
    function flashNotice(text) {
      setState({ notice: text });
      if (noticeTimer) window.clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => setState({ notice: '' }), 6000);
    }

    let pendingAnchor = '';
    let findRanges = [];

    function scrollToAnchor(anchor, behavior) {
      if (!anchor) return false;
      const target = document.getElementById(anchor);
      if (!target) return false;
      try { target.scrollIntoView({ block: 'start', behavior: behavior || 'auto' }); } catch (error) { target.scrollIntoView(); }
      return true;
    }

    /** A chapter link or an anchor inside the current one, or the browser for outside links. */
    function followLink(target) {
      if (!target) return;
      if (target.kind === 'external') {
        try { window.open(target.href, '_blank', 'noopener'); } catch (error) { /* ignore */ }
        return;
      }
      if (target.kind === 'anchor') { scrollToAnchor(target.anchor, 'smooth'); return; }
      if (target.kind === 'chapter') {
        setState({ tocOpen: false });
        pendingAnchor = target.anchor || '';
        readChapter(target.index, 0);
      }
    }

    function clearFindHighlights() {
      findRanges = [];
      if (typeof CSS === 'undefined' || !CSS.highlights) return;
      CSS.highlights.delete('dseb-find');
      CSS.highlights.delete('dseb-find-active');
    }

    /** Range-based matches: no DOM mutation, so React keeps owning the chapter. */
    function computeFind(container, query) {
      findRanges = [];
      if (!container || !query) return 0;
      const needle = query.toLowerCase();
      const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
      let node = walker.nextNode();
      while (node && findRanges.length < 500) {
        const text = node.nodeValue || '';
        if (text) {
          const lower = text.toLowerCase();
          let from = 0;
          for (;;) {
            const at = lower.indexOf(needle, from);
            if (at < 0) break;
            const range = document.createRange();
            range.setStart(node, at);
            range.setEnd(node, at + needle.length);
            findRanges.push(range);
            from = at + Math.max(1, needle.length);
            if (findRanges.length >= 500) break;
          }
        }
        node = walker.nextNode();
      }
      return findRanges.length;
    }

    function paintFind(activeIndex) {
      if (typeof CSS === 'undefined' || !CSS.highlights || typeof window.Highlight !== 'function') return false;
      CSS.highlights.delete('dseb-find');
      CSS.highlights.delete('dseb-find-active');
      if (!findRanges.length) return true;
      CSS.highlights.set('dseb-find', new window.Highlight(...findRanges));
      const active = findRanges[activeIndex];
      if (active) CSS.highlights.set('dseb-find-active', new window.Highlight(active));
      return true;
    }

    function revealFind(container, index) {
      const range = findRanges[index];
      if (!range || !container) return;
      const box = range.getBoundingClientRect();
      const frame = container.getBoundingClientRect();
      container.scrollTop += box.top - frame.top - frame.height / 3;
    }

    let active = null;
    let pendingRatio = 0;
    /** Scroll fraction inside the current chapter, saved as the reading position. */
    let currentRatio = 0;

    function isZip(buffer) {
      const bytes = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
      return bytes.length === 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    }

    function describe(error) {
      const message = error && error.message ? String(error.message) : '';
      return message ? t('error') + ' — ' + message : t('error');
    }

    function refreshLibrary() {
      return listLibrary()
        .then((rows) => {
          const library = rows
            .filter((row) => row && row.id)
            .map((row) => {
              const progress = progressOf(row.id);
              return { ...row, progress };
            })
            .sort((left, right) => (right.addedAt || 0) - (left.addedAt || 0));
          setState({ library, libraryLoaded: true });
        })
        .catch(() => setState({ libraryLoaded: true, error: t('storageError') }));
    }

    /** Load the reading preferences and the shelf once, whichever way the tab appears. */
    function ensureReady() {
      if (!snapshot.prefsLoaded) {
        const prefs = readPrefs();
        setState({ prefsLoaded: true, fontSize: prefs.fontSize, lineHeight: prefs.lineHeight });
      }
      if (!snapshot.libraryLoaded) refreshLibrary();
    }

    /** Open (or reveal) the reader tab in the right sidebar, beside the conversation. */
    function serviceOf(name) {
      const ctx = ctxRef.current;
      if (!ctx || typeof ctx.get !== 'function') return null;
      try { return ctx.get(name) || null; } catch (error) { return null; }
    }

    /**
     * Register the sidebar tab type. The registry can be unavailable while the
     * plugin activates, so this runs again on demand instead of silently failing.
     */
    function registerTabType() {
      if (tabTypeDisposer) return true;
      const tabs = serviceOf('sidebarRightTabs');
      if (!tabs || typeof tabs.register !== 'function') return false;
      try {
        tabTypeDisposer = tabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          title: () => t('open'),
          keepMounted: true,
        });
        return true;
      } catch (error) {
        return false;
      }
    }

    function openBookTab() {
      ensureReady();
      const sidebar = serviceOf('sidebarRight') || sidebarRef.current;
      if (!sidebar || typeof sidebar.openTab !== 'function') {
        setState({ error: 'right sidebar is unavailable' });
        return;
      }
      if (!registerTabType()) {
        setState({ error: 'the reader tab type is not registered yet' });
        return;
      }
      try {
        const tabId = sidebar.openTab(TAB_KIND, { openMode: 'foreground' });
        if (tabId && typeof sidebar.focus === 'function') {
          // A restored tab can be revealed while its column stays collapsed.
          sidebar.focus(tabId, { reveal: true });
        } else {
          const layout = serviceOf('layout');
          if (layout && typeof layout.openRightbar === 'function') layout.openRightbar(false, false);
        }
        setState({ error: '' });
      } catch (error) {
        setState({ error: describe(error) });
      }
    }

    function setFontSize(delta) {
      const fontSize = clamp(snapshot.fontSize + delta, 14, 34);
      setState({ fontSize });
      writePrefs({ fontSize, lineHeight: snapshot.lineHeight });
    }

    async function readChapter(index, ratio) {
      if (!active) return;
      const total = active.book.chapters.length;
      const bounded = clamp(index, 0, Math.max(0, total - 1));
      releaseObjectUrls();
      pendingRatio = ratio || 0;
      currentRatio = ratio || 0;
      setState({
        chapterIndex: bounded,
        busy: true,
        error: '',
        resumed: false,
        percent: total > 0 ? bounded / total : 0,
      });
      try {
        const content = await active.book.load(bounded);
        setState({ content, busy: false });
        writeProgress(active.id, bounded, pendingRatio);
      } catch (error) {
        setState({ busy: false, error: describe(error), content: null });
      }
    }

    function gotoChapter(index) {
      if (!active) return;
      readChapter(index, 0);
    }

    function stepChapter(delta) {
      if (!active || !snapshot.book) return;
      const next = clamp(snapshot.chapterIndex + delta, 0, snapshot.book.chapters.length - 1);
      if (next === snapshot.chapterIndex) return;
      readChapter(next, 0);
    }

    async function openBuffer(record, buffer) {
      setState({ busy: true, error: '' });
      try {
        const book = /\.epub$/i.test(record.name) || isZip(buffer)
          ? await parseEpub(buffer)
          : parsePlainText(buffer, record.name);
        if (!book.chapters.length) throw new Error(t('noChapters'));
        active = { id: record.id, book };
        record = {
          ...record,
          title: record.title && book.kind === 'text' ? record.title : (book.title || record.title),
          author: book.author || record.author || '',
          chapters: book.chapters.length,
        };
        updateBookMeta(record).catch(() => {});
        const progress = progressOf(record.id);
        const startIndex = progress ? clamp(progress.chapter, 0, book.chapters.length - 1) : 0;
        setState({
          view: 'read',
          busy: false,
          error: '',
          book,
          bookId: record.id,
          chapterIndex: startIndex,
          content: null,
          percent: book.chapters.length ? startIndex / book.chapters.length : 0,
        });
        await readChapter(startIndex, progress ? progress.ratio : 0);
        if (progress && (startIndex > 0 || progress.ratio > 0.01)) setState({ resumed: true });
        if (snapshot.libraryLoaded) refreshLibrary();
      } catch (error) {
        setState({ busy: false, error: describe(error) });
      }
    }

    async function addFile(file) {
      if (!file) return;
      const name = file.name || 'book';
      if (!/\.(epub|txt|md|markdown|text)$/i.test(name) && file.type !== 'application/epub+zip' && !/^text\//.test(file.type || '')) {
        setState({ error: t('unsupported') });
        return;
      }
      setState({ busy: true, error: '' });
      try {
        const buffer = await file.arrayBuffer();
        const id = name + ':' + file.size + ':' + (file.lastModified || 0);
        const record = {
          id,
          name,
          title: name.replace(/\.[a-z0-9]+$/i, ''),
          author: '',
          size: file.size,
          addedAt: Date.now(),
        };
        await saveBook(record, buffer);
        await openBuffer(record, buffer);
        refreshLibrary();
      } catch (error) {
        setState({ busy: false, error: describe(error) });
      }
    }

    async function openLibraryBook(record) {
      setState({ busy: true, error: '' });
      try {
        const buffer = await readBookData(record.id);
        if (!buffer) throw new Error('this book is no longer stored');
        await openBuffer(record, buffer);
      } catch (error) {
        setState({ busy: false, error: describe(error) });
      }
    }

    /* ------------------------------------------------------------ discovery */

    async function runSearch() {
      const query = (snapshot.query || '').trim();
      if (!query || snapshot.searching) return;
      setState({ searching: true, error: '', searchResults: null, searchNote: '', searchTotal: 0 });
      try {
        const path = '/ebook-api/search?q=' + encodeURIComponent(query) + '&limit=20';
        const response = await fetch(path);
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || ('HTTP ' + response.status));
        setState({
          searching: false,
          searchResults: Array.isArray(payload.results) ? payload.results : [],
          searchNote: payload.note || '',
          searchTotal: Number(payload.total) || 0,
        });
      } catch (error) {
        setState({
          searching: false,
          searchResults: [],
          error: ((error && error.message) || 'search failed'),
        });
      }
    }

    function stepFind(delta) {
      const total = snapshot.findCount;
      if (!total) return;
      setState({ findActive: (snapshot.findActive + delta + total) % total });
    }

    function closeFind() {
      clearFindHighlights();
      setState({ findOpen: false, findCount: 0, findActive: 0 });
    }

    function clearSearch() {
      setState({ searchResults: null, searching: false, searchNote: '', searchTotal: 0 });
    }

    /** Persist crawled text as a readable .txt book and open it. */
    async function saveCrawledBook(payload, fallbackTitle, idKey) {
      const text = String(payload.text || '');
      if (!text.trim()) throw new Error(t('extractEmpty'));
      const bytes = new TextEncoder().encode(text);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const heading = cleanText(payload.title) || cleanText(fallbackTitle) || 'article';
      const name = heading.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) + '.txt';
      const record = {
        id: 'crawl:' + idKey + ':' + buffer.byteLength,
        name,
        title: heading,
        author: '',
        size: buffer.byteLength,
        addedAt: Date.now(),
      };
      await saveBook(record, buffer);
      clearSearch();
      await openBuffer(record, buffer);
      refreshLibrary();
      flashNotice(t('importedCount', { count: payload.pages || 1 }) + (payload.truncated ? ' · 已到抓取上限' : ''));
      return payload;
    }

    /** When a page exposes no file, pull its article text into a readable book. */
    async function extractResult(result) {
      if (!result || !result.pageUrl) return;
      setState({ busy: true, error: '' });
      try {
        const response = await fetch('/ebook-api/extract?u=' + encodeURIComponent(result.pageUrl) + '&pages=12');
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const reason = String(payload.error || '');
          throw new Error(/HTTP 40[13]/.test(reason) ? '这个站点拒绝抓取，请换一个结果' : (reason || ('HTTP ' + response.status)));
        }
        return await saveCrawledBook(payload, result.title, result.pageUrl || '');
      } catch (error) {
        setState({ busy: false, error: t('extractFailed') + ' — ' + ((error && error.message) || '') });
      }
    }

    /** Collect a book straight from a URL the user pastes: a 目录 page or a chapter. */
    async function importFromUrl() {
      const target = String(snapshot.importUrl || '').trim();
      if (!/^https?:\/\//i.test(target)) {
        setState({ error: '请粘贴以 http:// 或 https:// 开头的网址' });
        return;
      }
      setState({ importing: true, error: '' });
      try {
        const response = await fetch('/ebook-api/extract?u=' + encodeURIComponent(target) + '&pages=20');
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          const reason = String(payload.error || '');
          throw new Error(/HTTP 40[13]/.test(reason) ? '这个站点拒绝抓取' : (reason || ('HTTP ' + response.status)));
        }
        await saveCrawledBook(payload, '', target);
        setState({ importUrl: '', importOpen: false, importing: false });
      } catch (error) {
        setState({ importing: false, error: t('extractFailed') + ' — ' + ((error && error.message) || '') });
      }
    }

    async function downloadResult(result) {
      if (!result) return;
      setState({ busy: true, error: '' });
      try {
        const path = '/ebook-api/download?u=' + encodeURIComponent(String(result.pageUrl || ''));
        const response = await fetch(path);
        if (!response.ok) {
          const detail = await response.json().catch(() => ({}));
          const candidates = Array.isArray(detail.candidates) ? detail.candidates.length : 0;
          const reason = detail.error === 'no file on this page'
            ? '这个页面没有可直接下载的文件，用「打开页面」手动下载'
            : detail.error === 'file links did not return a file'
              ? '页面里有 ' + candidates + ' 个文件链接，但都没能取出文件'
              : (detail.error || ('HTTP ' + response.status));
          throw new Error(reason);
        }
        const buffer = await response.arrayBuffer();
        const encoded = response.headers.get('x-ebook-name') || '';
        let name = result.title ? String(result.title).trim() : 'book';
        if (encoded) {
          try { name = decodeURIComponent(encoded); } catch (error) { /* keep the title */ }
        }
        if (!/\.[a-z0-9]+$/i.test(name)) name += '.txt';
        const record = {
          id: 'remote:' + (result.id || result.pageUrl) + ':' + buffer.byteLength,
          name,
          title: result.title || name,
          author: result.author || '',
          size: buffer.byteLength,
          addedAt: Date.now(),
        };
        await saveBook(record, buffer);
        clearSearch();
        await openBuffer(record, buffer);
        refreshLibrary();
      } catch (error) {
        setState({
          busy: false,
          error: t('downloadFailed') + ' — ' + ((error && error.message) || ''),
        });
      }
    }

    async function removeLibraryBook(record) {
      if (!window.confirm(t('removeConfirm'))) return;
      if (active && active.id === record.id) {
        active = null;
        releaseObjectUrls();
        setState({ book: null, bookId: '', content: null, view: 'library', chapterIndex: 0, percent: 0 });
      }
      try { await deleteBook(record.id); } catch (error) { /* ignore */ }
      refreshLibrary();
    }

    function showLibrary() {
      setState({ view: 'library', error: '', resumed: false });
      refreshLibrary();
    }

    /** Search snippets arrive with markup and hydration JSON: keep the leading plain sentence. */
    function cleanText(value, max) {
      const text = String(value == null ? '' : value)
        .replace(/&(?:lt|gt|#\d+);[\s\S]*$/, '')
        .split(/[<{]/)[0]
        .replace(/^[\s·\-|]+/, '')
        .replace(/\s+/g, ' ')
        .trim();
      return max ? text.slice(0, max) : text;
    }

    /* -------------------------------------------------------------------- css */

    const CSS = `
.dseb-trigger{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .12s ease,color .12s ease}
.dseb-trigger:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dseb-trigger:active{background:var(--dsw-alias-interactive-bg-active)}
.dseb-trigger svg{display:block}
.dseb-root{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.dseb-head{display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 8px 6px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none}
.dseb-head-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.dseb-title{font-size:14px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dseb-sub{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dseb-tools{display:flex;align-items:center;gap:2px;flex:none;flex-wrap:wrap;justify-content:flex-end}
.dseb-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:28px;min-width:28px;padding:0 10px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;cursor:pointer;transition:background .12s ease,color .12s ease}
.dseb-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dseb-btn:active:not(:disabled){background:var(--dsw-alias-interactive-bg-active)}
.dseb-btn:disabled{opacity:.4;cursor:not-allowed}
.dseb-btn.is-on{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dseb-btn.is-primary{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l3)}
.dseb-btn.is-primary:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dseb-btn.is-primary:active:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dseb-btn svg{display:block}
.dseb-body{position:relative;display:flex;flex:1;min-height:0}
.dseb-toc{position:absolute;top:0;bottom:0;left:0;width:min(264px,86%);z-index:3;background:var(--dsw-alias-bg-layer-1);border-radius:0 var(--dsw-radius-lg) var(--dsw-radius-lg) 0;box-shadow:var(--dsw-elevation-panel);overflow-y:auto;padding:10px 8px}
.dseb-toc-scrim{position:absolute;inset:0;z-index:2;border:none;padding:0;background:var(--dsw-alias-bg-base);opacity:.42;cursor:default}
.dseb-toc-title{font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-secondary);padding:6px 10px 8px}
.dseb-toc-item{display:block;width:100%;text-align:left;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.45;padding:7px 10px;border-radius:8px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dseb-toc-item:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dseb-toc-item.is-current{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.dseb-scroll{flex:1;min-width:0;overflow-y:auto;scroll-behavior:auto}
.dseb-prose{max-width:720px;margin:0 auto;padding:26px 20px 72px;font-size:var(--dseb-fs,19px);line-height:var(--dseb-lh,1.85);overflow-wrap:break-word}
.dseb-prose .dseb-p{margin:0 0 .85em}
.dseb-prose .dseb-h1{font-size:1.5em;margin:1.1em 0 .5em;line-height:1.35}
.dseb-prose .dseb-h2{font-size:1.28em;margin:1.05em 0 .45em;line-height:1.4}
.dseb-prose .dseb-h3{font-size:1.12em;margin:1em 0 .4em;line-height:1.45}
.dseb-prose .dseb-blockquote{margin:.9em 0;padding:.1em 0 .1em 14px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.dseb-prose .dseb-pre{white-space:pre-wrap;font-size:.88em;background:var(--dsw-alias-bg-layer-2);padding:12px 14px;border-radius:8px;overflow-x:auto;margin:.9em 0}
.dseb-prose .dseb-ul,.dseb-prose .dseb-ol{padding-left:1.35em;margin:.6em 0}
.dseb-prose .dseb-li{margin:.2em 0}
.dseb-prose .dseb-hr{border:none;border-top:1px solid var(--dsw-alias-border-l1);margin:1.4em 0}
.dseb-prose .dseb-img{display:block;max-width:100%;height:auto;margin:1.1em auto;border-radius:6px}
.dseb-prose .dseb-link{color:var(--dsw-alias-brand-primary);text-decoration:underline;text-underline-offset:2px}
.dseb-prose .dseb-figure{margin:1em 0}
.dseb-prose .dseb-figcaption{font-size:.85em;color:var(--dsw-alias-label-secondary);text-align:center;margin-top:.4em}
.dseb-foot{flex:none;display:flex;align-items:center;gap:10px;min-height:34px;padding:0 12px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dseb-bar{flex:1;height:3px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dseb-bar span{display:block;height:100%;background:var(--dsw-alias-brand-primary);transition:width .18s ease}
.dseb-library{flex:1;min-height:0;overflow-y:auto;padding:16px 14px 24px}
.dseb-search{display:flex;align-items:center;gap:8px;padding:10px 14px 8px;border-bottom:1px solid var(--dsw-alias-border-l1);flex:none;flex-wrap:wrap}
.dseb-input{flex:1;min-width:110px;height:28px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:18px;outline:none}
.dseb-input:focus{border-color:var(--dsw-alias-brand-primary)}
.dseb-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.75}
.dseb-library-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
.dseb-library-title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dseb-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:40px 16px;color:var(--dsw-alias-label-secondary)}
.dseb-empty-title{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dseb-empty-hint{font-size:12.5px;max-width:380px;line-height:1.6}
.dseb-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;border:1px solid transparent;cursor:pointer;overflow:hidden}
.dseb-row > .dseb-btn{flex:none}
.dseb-row:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l1)}
.dseb-row-open{display:flex;align-items:center;gap:12px;flex:1;min-width:0;padding:0;border:none;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:8px}
.dseb-row-main{flex:1 1 auto;min-width:0;overflow:hidden;display:flex;flex-direction:column;gap:3px}
.dseb-row-title{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dseb-row-sub{font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dseb-findcount{min-width:46px;text-align:center;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
::highlight(dseb-find){background:color-mix(in srgb, var(--dsw-alias-brand-primary) 34%, transparent);color:inherit}
::highlight(dseb-find-active){background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.dseb-row .dseb-btn{opacity:.55}
.dseb-row:hover .dseb-btn,.dseb-row:focus-within .dseb-btn{opacity:1}
.dseb-drop{position:absolute;inset:10px;border:1.5px dashed var(--dsw-alias-brand-primary);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:13px;color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-overlay);pointer-events:none}
.dseb-status{padding:10px 16px;font-size:12px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:8px;flex:none}
.dseb-status.is-error{color:var(--dsw-alias-state-error-primary)}
.dseb-spinner{width:12px;height:12px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:dseb-spin .7s linear infinite}
@keyframes dseb-spin{to{transform:rotate(360deg)}}
`;

    /* -------------------------------------------------------------- components */

    const BookIcon = (props) => h('svg', {
      viewBox: '0 0 24 24', width: props && props.size ? props.size : 16, height: props && props.size ? props.size : 16,
      fill: 'none', 'aria-hidden': true,
    },
      h('path', {
        d: 'M4 5.6c2.7-.6 5.3-.2 8 1.2v12c-2.7-1.4-5.3-1.8-8-1.2V5.6Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
      }),
      h('path', {
        d: 'M20 5.6c-2.7-.6-5.3-.2-8 1.2v12c2.7-1.4 5.3-1.8 8-1.2V5.6Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
      }));

    const StyleTag = () => h('style', { 'data-ebook-reader': '' }, CSS);

    function Trigger() {
      const state = useStore();
      useTranslate();
      const label = state.error ? t('open') + ' — ' + state.error : t('open');
      return h(React.Fragment, null,
        h(StyleTag),
        h('button', {
          type: 'button',
          className: 'dseb-trigger',
          title: label,
          'aria-label': label,
          onClick: openBookTab,
        }, h(BookIcon, { size: 16 })));
    }

    function LibraryView(props) {
      const { state, inputRef } = props;
      const rows = state.library;
      const results = state.searchResults;
      const searching = state.searching;

      const shelf = rows.length === 0
        ? h('div', { className: 'dseb-empty', role: 'status', 'aria-live': 'polite' },
            state.libraryLoaded
              ? h(React.Fragment, null,
                  h('div', { style: { color: 'var(--dsw-alias-state-idle-primary)' } }, h(BookIcon, { size: 28 })),
                  h('div', { className: 'dseb-empty-title' }, t('empty')),
                  h('div', { className: 'dseb-empty-hint' }, t('emptyHint')),
                  h('div', {
                    className: 'dseb-empty-hint',
                    style: { color: 'var(--dsw-alias-label-secondary)', opacity: 0.8 },
                  }, t('dropHint')),
                  h('button', {
                    type: 'button',
                    className: 'dseb-btn is-primary',
                    onClick: () => inputRef.current && inputRef.current.click(),
                  }, h(BookIcon, { size: 14 }), t('add')))
              : h(React.Fragment, null,
                  h('span', { className: 'dseb-spinner' }),
                  h('div', { className: 'dseb-empty-title' }, t('loading'))))
        : rows.map((row) => {
            const total = Math.max(1, row.chapters || 1);
            const percent = row.progress
              ? Math.round(((row.progress.chapter + (row.progress.ratio || 0)) / total) * 100)
              : 0;
            return h('div', { key: row.id, className: 'dseb-row' },
              h('button', {
                type: 'button',
                className: 'dseb-row-open',
                title: row.title || row.name,
                onClick: () => openLibraryBook(row),
              },
                h('span', {
                  style: {
                    color: 'var(--dsw-alias-label-secondary)',
                    flex: 'none',
                    display: 'inline-flex',
                  },
                }, h(BookIcon, { size: 20 })),
                h('span', { className: 'dseb-row-main' },
                  h('span', { className: 'dseb-row-title' }, row.title || row.name),
                  h('span', { className: 'dseb-row-sub' },
                    [row.author, row.progress ? t('percentRead', { percent: clamp(percent, 0, 100) }) : '']
                      .filter(Boolean).join(' · ')))),
              h('button', {
                type: 'button',
                className: 'dseb-btn',
                title: t('remove'),
                'aria-label': t('remove'),
                onClick: () => removeLibraryBook(row),
              }, '✕'));
          });

      const resultList = results === null ? shelf : (
        searching
          ? h('div', { className: 'dseb-status', role: 'status', 'aria-live': 'polite' },
              h('span', { className: 'dseb-spinner' }),
              t('searching'))
          : results.length === 0
            ? h('div', { className: 'dseb-empty', role: 'status' },
                h('div', { className: 'dseb-empty-title' }, t('noResults')),
                state.searchNote ? h('div', { className: 'dseb-empty-hint' }, state.searchNote) : null)
            : results.map((result, index) => h('div', { key: (result.id || result.pageUrl || '') + ':' + index, className: 'dseb-row' },
                h('span', {
                  style: { color: 'var(--dsw-alias-label-secondary)', flex: 'none', display: 'inline-flex' },
                }, h(BookIcon, { size: 20 })),
                h('span', { className: 'dseb-row-main' },
                  h('span', { className: 'dseb-row-title', title: cleanText(result.title) }, cleanText(result.title) || t('noResults')),
                  h('span', { className: 'dseb-row-sub' },
                    [result.platform || result.host, result.author, result.snippet ? cleanText(result.snippet, 80) : '']
                      .filter(Boolean).join(' · '))),
                result.downloadable
                  ? h('button', {
                      type: 'button',
                      className: 'dseb-btn is-primary',
                      title: t('download') + ' ' + (result.title || ''),
                      'aria-label': t('download') + ' ' + (result.title || ''),
                      onClick: () => downloadResult(result),
                    }, t('download'))
                  : h('button', {
                      type: 'button',
                      className: 'dseb-btn is-primary',
                      title: t('extract') + ' ' + (result.title || ''),
                      'aria-label': t('extract') + ' ' + (result.title || ''),
                      onClick: () => extractResult(result),
                    }, t('extract')))));

      return h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } },
        h('div', { className: 'dseb-search' },
          h('input', {
            className: 'dseb-input',
            type: 'search',
            value: state.query,
            placeholder: t('searchPlaceholder'),
            'aria-label': t('searchPlaceholder'),
            onChange: (event) => setState({ query: event.target.value }),
            onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); runSearch(); } },
          }),
          h('button', {
            type: 'button',
            className: 'dseb-btn is-primary',
            disabled: searching || !String(state.query || '').trim(),
            onClick: runSearch,
          }, t('search')),
          h('button', {
            type: 'button',
            className: 'dseb-btn' + (state.importOpen ? ' is-on' : ''),
            title: t('importOpen'),
            'aria-label': t('importOpen'),
            'aria-pressed': state.importOpen ? 'true' : 'false',
            onClick: () => setState({ importOpen: !state.importOpen }),
          }, h('span', { 'aria-hidden': 'true' }, '⤓'))),
        state.importOpen
          ? h('div', { className: 'dseb-search' },
              h('input', {
                className: 'dseb-input',
                type: 'url',
                value: state.importUrl,
                placeholder: t('importPlaceholder'),
                'aria-label': t('importPlaceholder'),
                onChange: (event) => setState({ importUrl: event.target.value }),
                onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); importFromUrl(); } },
              }),
              h('button', {
                type: 'button',
                className: 'dseb-btn is-primary',
                disabled: state.importing || !String(state.importUrl || '').trim(),
                onClick: importFromUrl,
              }, state.importing ? t('importing') : t('importStart')))
          : null,
        h('div', { className: 'dseb-library' },
          h('div', { className: 'dseb-library-head' },
            h('span', { className: 'dseb-library-title' },
              results === null
                ? t('library')
                : (searching ? t('searching') : t('resultsCount', { count: results.length }))),
            results !== null && state.searchNote
              ? h('span', { className: 'dseb-findcount', style: { flex: '1' } }, state.searchNote)
              : null,
            results === null
              ? (rows.length > 0 ? h('button', {
                  type: 'button',
                  className: 'dseb-btn is-primary',
                  onClick: () => inputRef.current && inputRef.current.click(),
                }, h(BookIcon, { size: 14 }), t('add')) : null)
              : h('button', { type: 'button', className: 'dseb-btn', onClick: clearSearch }, t('backToShelf'))),
          resultList));

    }

    /** Chapter body kept out of the scroll-driven re-render: same props, same tree. */
    const Prose = React.memo(function Prose(props) {
      return h('div', {
        className: 'dseb-prose',
        style: { '--dseb-fs': props.fontSize + 'px', '--dseb-lh': String(props.lineHeight) },
      }, props.nodes || null);
    });

    function ReadView(props) {
      const { state, scrollRef, onScroll, onPickChapter, onCloseToc } = props;
      const chapters = state.book ? state.book.chapters : [];
      return h('div', { className: 'dseb-body' },
        state.tocOpen ? h('button', {
          type: 'button',
          className: 'dseb-toc-scrim',
          'aria-label': t('closeContents'),
          onClick: onCloseToc,
        }) : null,
        state.tocOpen ? h('div', { className: 'dseb-toc' },
          h('div', { className: 'dseb-toc-title' }, t('contents')),
          chapters.map((chapter, index) => h('button', {
            key: index,
            type: 'button',
            className: 'dseb-toc-item' + (index === state.chapterIndex ? ' is-current' : ''),
            'aria-current': index === state.chapterIndex ? 'true' : undefined,
            title: chapter.title || t('chapterLabel', { number: index + 1 }),
            onClick: () => onPickChapter(index),
          }, chapter.title || t('chapterLabel', { number: index + 1 })))) : null,
        h('div', {
          className: 'dseb-scroll',
          ref: scrollRef,
          onScroll,
          tabIndex: 0,
        }, h(Prose, { nodes: state.content, fontSize: state.fontSize, lineHeight: state.lineHeight })));
    }

    /** Docked reader: the body of the sidebar-right tab registered as TAB_KIND. */
    function ReaderPanel(props) {
      const state = useStore();
      useTranslate();
      const inputRef = React.useRef(null);
      const scrollRef = React.useRef(null);
      const saveTimerRef = React.useRef(0);
      const useTabInfo = props && props.useTabInfo;
      const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : null;
      const tabId = tabInfo && tabInfo.tab ? tabInfo.tab.id : null;

      React.useEffect(() => { ensureReady(); }, []);
      React.useEffect(() => () => window.clearTimeout(saveTimerRef.current), []);

      React.useEffect(() => {
        const container = scrollRef.current;
        if (!container || state.view !== 'read' || !state.findOpen) {
          if (findRanges.length) clearFindHighlights();
          return undefined;
        }
        const count = computeFind(container, state.findQuery);
        if (count !== snapshot.findCount) setState({ findCount: count });
        if (count > 0) {
          const index = clamp(snapshot.findActive, 0, count - 1);
          paintFind(index);
          revealFind(container, index);
        } else {
          paintFind(-1);
        }
        return undefined;
      }, [state.content, state.findQuery, state.findActive, state.findOpen, state.view]);

      React.useEffect(() => () => clearFindHighlights(), []);

      React.useEffect(() => {
        const element = scrollRef.current;
        if (!element || state.view !== 'read') return undefined;
        element.scrollTop = 0;
        const anchor = pendingAnchor;
        pendingAnchor = '';
        if (anchor) {
          const jump = () => scrollToAnchor(anchor, 'auto');
          window.requestAnimationFrame(jump);
          return () => undefined;
        }
        const ratio = pendingRatio;
        pendingRatio = 0;
        if (!(ratio > 0)) return undefined;
        const apply = () => {
          const max = Math.max(0, element.scrollHeight - element.clientHeight);
          element.scrollTop = ratio * max;
        };
        window.requestAnimationFrame(apply);
        const timer = window.setTimeout(apply, 320);
        return () => window.clearTimeout(timer);
      }, [state.content, state.view]);

      const onScroll = React.useCallback((event) => {
        const element = event.currentTarget;
        const max = Math.max(0, element.scrollHeight - element.clientHeight);
        const ratio = max > 0 ? clamp(element.scrollTop / max, 0, 1) : 0;
        currentRatio = ratio;
        const chapters = snapshot.book ? snapshot.book.chapters.length : 1;
        const percent = clamp((snapshot.chapterIndex + ratio) / Math.max(1, chapters), 0, 1);
        if (Math.round(percent * 1000) !== Math.round(snapshot.percent * 1000)) setState({ percent });
        if (active) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = window.setTimeout(() => {
            writeProgress(active.id, snapshot.chapterIndex, ratio);
          }, 600);
        }
      }, []);

      // Scoped to the panel: arrow keys must not flip chapters while the user types in chat.
      const onKeyDown = React.useCallback((event) => {
        if ((event.ctrlKey || event.metaKey) && (event.key === 'f' || event.key === 'F')) {
          event.preventDefault();
          if (snapshot.view === 'read') setState({ findOpen: true, findActive: 0 });
          return;
        }
        const target = event.target;
        const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || (target && target.isContentEditable)) return;
        if (snapshot.view !== 'read') return;
        if (event.key === 'ArrowLeft') { event.preventDefault(); stepChapter(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); stepChapter(1); }
      }, []);

      const pickChapter = (index) => {
        setState({ tocOpen: false });
        gotoChapter(index);
      };

      const closeTab = () => {
        const sidebar = sidebarRef.current;
        if (!sidebar || !tabId || typeof sidebar.close !== 'function') return;
        try { sidebar.close(tabId); } catch (error) { /* the tab may already be gone */ }
      };

      const reading = state.view === 'read' && state.book;
      const chapterCount = state.book ? state.book.chapters.length : 0;
      const chapterTitle = reading && state.book.chapters[state.chapterIndex]
        ? (state.book.chapters[state.chapterIndex].title || t('chapterLabel', { number: state.chapterIndex + 1 }))
        : '';
      const percentLabel = t('percentRead', { percent: Math.max(0, Math.min(100, Math.round(state.percent * 100))) });

      return h('div', {
        className: 'dseb-root',
        role: 'region',
        'aria-label': t('title'),
        onKeyDown,
        onDragOver: (event) => { event.preventDefault(); if (!state.dragging) setState({ dragging: true }); },
        onDragLeave: (event) => {
          if (event.currentTarget === event.target) setState({ dragging: false });
        },
        onDrop: (event) => {
          event.preventDefault();
          setState({ dragging: false });
          const file = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
          if (file) addFile(file);
        },
      },
        h(StyleTag),
        h('div', { className: 'dseb-head' },
          h('div', { className: 'dseb-head-main' },
            h('div', { className: 'dseb-title', title: reading ? (state.book.title || state.bookId) : t('library') },
              reading ? (state.book.title || state.bookId) : t('library')),
            h('div', { className: 'dseb-sub' },
              reading
                ? [state.book.author || '', chapterTitle, chapterCount + ' ' + t('chapters')].filter(Boolean).join(' · ')
                : t('shelfSummary', { count: state.library.length }))),
          h('div', { className: 'dseb-tools' },
            reading ? h('button', {
              type: 'button',
              className: 'dseb-btn',
              title: t('library'),
              'aria-label': t('library'),
              onClick: showLibrary,
            }, t('library')) : null,
            reading ? h('button', {
              type: 'button',
              className: 'dseb-btn' + (state.findOpen ? ' is-on' : ''),
              title: t('find'),
              'aria-label': t('find'),
              'aria-pressed': state.findOpen ? 'true' : 'false',
              onClick: () => setState({ findOpen: !state.findOpen, findActive: 0 }),
            }, h('span', { 'aria-hidden': 'true' }, '⌕')) : null,
            reading ? h('button', {
              type: 'button',
              className: 'dseb-btn',
              title: t('contents'),
              'aria-label': t('contents'),
              'aria-expanded': state.tocOpen ? 'true' : 'false',
              onClick: () => setState({ tocOpen: !state.tocOpen }),
            }, h('span', { 'aria-hidden': 'true' }, '☰')) : null,
            reading ? h('button', {
              type: 'button', className: 'dseb-btn', disabled: state.chapterIndex <= 0,
              title: t('prev'), 'aria-label': t('prev'), onClick: () => stepChapter(-1),
            }, '‹') : null,
            reading ? h('button', {
              type: 'button', className: 'dseb-btn', disabled: state.chapterIndex >= chapterCount - 1,
              title: t('next'), 'aria-label': t('next'), onClick: () => stepChapter(1),
            }, '›') : null,
            reading ? h('button', {
              type: 'button', className: 'dseb-btn',
              title: t('fontSize') + ' (' + state.fontSize + 'px)',
              'aria-label': t('fontSize') + ' (' + state.fontSize + 'px) −',
              onClick: () => setFontSize(-1),
            }, 'A−') : null,
            reading ? h('button', {
              type: 'button', className: 'dseb-btn',
              title: t('fontSize') + ' (' + state.fontSize + 'px)',
              'aria-label': t('fontSize') + ' (' + state.fontSize + 'px) +',
              onClick: () => setFontSize(1),
            }, 'A+') : null,
            h('button', {
              type: 'button',
              className: 'dseb-btn',
              title: t('closeReaderTab'),
              'aria-label': t('closeReaderTab'),
              onClick: closeTab,
            }, '✕'))),
        state.error
          ? h('div', { className: 'dseb-status is-error', role: 'alert' }, state.error)
          : null,
        state.notice
          ? h('div', { className: 'dseb-status', role: 'status' }, state.notice)
          : null,
        state.busy
          ? h('div', { className: 'dseb-status', role: 'status', 'aria-live': 'polite' },
              h('span', { className: 'dseb-spinner' }), t('loading'))
          : null,
        reading && state.resumed && !state.busy
          ? h('div', { className: 'dseb-status', role: 'status' }, t('resumedHint'))
          : null,
        reading && state.findOpen
          ? h('div', { className: 'dseb-search' },
              h('input', {
                className: 'dseb-input',
                type: 'search',
                value: state.findQuery,
                placeholder: t('findPlaceholder'),
                'aria-label': t('findPlaceholder'),
                onChange: (event) => setState({ findQuery: event.target.value, findActive: 0 }),
                onKeyDown: (event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    if (state.findCount > 0) {
                      setState({ findActive: (state.findActive + (event.shiftKey ? -1 : 1) + state.findCount) % state.findCount });
                    }
                  }
                  if (event.key === 'Escape') { event.preventDefault(); closeFind(); }
                },
              }),
              h('span', { className: 'dseb-findcount', role: 'status' },
                state.findQuery
                  ? (state.findCount ? t('matches', { index: state.findActive + 1, count: state.findCount }) : t('noMatches'))
                  : ''),
              h('button', {
                type: 'button', className: 'dseb-btn', disabled: state.findCount === 0,
                title: t('findPrev'), 'aria-label': t('findPrev'),
                onClick: () => stepFind(-1),
              }, '‹'),
              h('button', {
                type: 'button', className: 'dseb-btn', disabled: state.findCount === 0,
                title: t('findNext'), 'aria-label': t('findNext'),
                onClick: () => stepFind(1),
              }, '›'),
              h('button', {
                type: 'button', className: 'dseb-btn',
                title: t('close'), 'aria-label': t('close'), onClick: closeFind,
              }, '✕')) : null,
        reading
          ? h(ReadView, {
              state,
              scrollRef,
              onScroll,
              onPickChapter: pickChapter,
              onCloseToc: () => setState({ tocOpen: false }),
            })
          : h(LibraryView, { state, inputRef }),
        reading ? h('div', { className: 'dseb-foot' },
          h('span', null, percentLabel),
          h('div', { className: 'dseb-bar' }, h('span', { style: { width: Math.max(1, Math.round(state.percent * 100)) + '%' } }))) : null,
        h('input', {
          type: 'file',
          accept: '.epub,.txt,.md,.markdown,application/epub+zip,text/plain,text/markdown',
          ref: inputRef,
          style: { display: 'none' },
          onChange: (event) => {
            const file = event.target.files && event.target.files[0];
            if (file) addFile(file);
            event.target.value = '';
          },
        }),
        state.dragging ? h('div', { className: 'dseb-drop' }, t('dropHint')) : null);
    }

    /* ------------------------------------------------------------------ apply */

    return {
      inject: ['slots'],
      apply(ctx) {
        ctxRef.current = ctx;
        const locale = typeof ctx.get === 'function' ? ctx.get('locale') : null;
        if (locale && typeof locale.register === 'function') {
          localeRef.current = locale;
          ctx.effect(() => {
            const disposers = [];
            try { disposers.push(locale.register(NS, 'en', DICTS.en)); } catch (error) { /* keep going */ }
            try { disposers.push(locale.register(NS, 'zh', DICTS.zh)); } catch (error) { /* keep going */ }
            if (typeof locale.bind === 'function') {
              const bound = locale.bind(NS);
              if (typeof bound === 'function') translateRef.current = bound;
            }
            return () => {
              for (const dispose of disposers) {
                try { dispose(); } catch (error) { /* ignore */ }
              }
            };
          }, 'ebook-reader: dictionaries');
        }

        ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'ebook-reader.trigger',
          order: 20,
          label: () => t('open'),
        }, Trigger)), 'ebook-reader: header trigger');

        const sidebar = typeof ctx.get === 'function' ? ctx.get('sidebarRight') : null;
        if (sidebar) {
          sidebarRef.current = sidebar;
          ctx.effect(() => () => { sidebarRef.current = null; }, 'ebook-reader: sidebar reference');
        }

        // Best effort here; openBookTab registers again if the registry was not ready yet.
        registerTabType();
        ctx.effect(() => () => {
          if (tabTypeDisposer) {
            try { tabTypeDisposer(); } catch (error) { /* already gone */ }
            tabTypeDisposer = null;
          }
        }, 'ebook-reader: tab type');

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
        }, ReaderPanel)), 'ebook-reader: tab body');

        ctx.effect(() => () => {
          releaseObjectUrls();
          active = null;
        }, 'ebook-reader: release');
      },
    };
  },
});
