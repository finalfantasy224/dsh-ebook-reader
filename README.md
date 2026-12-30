# DSH ebook reader

Read books inside [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) without leaving the
conversation: a docked reader tab in the right sidebar, a local shelf, EPUB/TXT/Markdown support, and a
search that can collect a book's chapters into the shelf.

![Plugin icon](icon.svg)

## Features

- **Docked, not modal** — the reader is a right-sidebar tab (`ctx.sidebarRight`), so the conversation stays
  visible; float or split the tab with the sidebar's own controls.
- **Reads** EPUB 2/3 (spine + navigation document or NCX, images resolved from inside the archive) and
  plain text / Markdown (UTF-8 with GB18030/GBK/Big5 fallback; a file with three or more `第N章` /
  `Chapter N` / `## Title` headings is split into chapters).
- **Reading state** — table of contents, chapter navigation, text size, reading position, in-chapter find
  (`Ctrl/⌘+F`, match count, range highlighting) and in-book links (anchors, cross-chapter, external).
- **Search and collect** — a generic web search (Baidu, falling back to Bing when Baidu answers with a
  captcha), ranked so reading pages come first, plus **抓取正文** to collect a page's chapters into a local
  `.txt`, and **从网址导入** to do the same from a table-of-contents or chapter URL you paste.

## How it works

Two halves in one bundle:

| Half | File | Role |
| --- | --- | --- |
| Client | `client.js` | The reader UI, the shelf, parsing, and the search/collect calls. |
| Host | `index.js` | Serves `/ebook-api/search`, `/ebook-api/download` and `/ebook-api/extract` on the DSH web server, so the page never makes a cross-origin request. |

Search results are de-duplicated and scored: 小说/章节/目录/全集/全文/在线阅读/txt/epub signals, known platform
domains (`PLATFORMS`) and chapter markers score up; encyclopedia, Q&A, forum and social pages score down.

Collection is bounded and polite: one request every ~350 ms, at most 20 chapters per import (12 from a
search result), 1.5 MB of text, three consecutive failures stop the run, and a 目录 page keeps its chapter
titles as headings so chapter navigation and progress still work afterwards. Downloads are capped at
40 MB, private addresses are refused, and only `.epub`/`.txt` are kept.

## What it does not do

Direct platform search is not available and was not faked: 起点 answers with an anti-bot challenge,
纵横 / 红袖 / 七猫 / 塔读 / 咪咕 / 掌阅 render results in JavaScript, 17K redirects, 番茄's search API needs a
signature, and both Baidu and Bing ignore `site:` for those domains. The plugin finds pages with a normal
search and collects the text those pages render for an ordinary browser.

It does not bypass logins, paywalls or net-disk sharing pages; those come back as an explicit error. What
you collect is written to this browser only — nothing is uploaded, and opening a book makes no model
request.

## Storage

Books live in the browser's IndexedDB (`dsh-ebook-reader`); reading positions and text size live in
`localStorage` under `dsh-ebook-reader:*`. Removing the bundle does not delete them; clear the site
storage to wipe the shelf.

## Install

Install this directory through **Plugins** → **Add plugin** (or `plugin_manager` with
`action: install_bundle` and this directory as the target). The bundle declares
`engines.dsh: ^0.4.0-rc.1`, the DSH version it was written against.

For development, the profile keeps a link to this directory, so editing `client.js`/`index.js` needs only a
profile recomposition (`set_plugin` on the row) and a page refresh.

## Licence and content

The plugin code is provided as-is for personal use. Books are **not** included, and copyright of anything
you collect or import stays with its author and platform — collect only what you have the right to read.
