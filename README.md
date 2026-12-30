# Ebook reader

Read EPUB, TXT and Markdown books inside DeepSeek Harness, without leaving the conversation.

## Where it is

A book icon sits in the session header, among the right-aligned session utilities. Select it to open
the reader as a tab in the right sidebar, so the conversation stays visible on the left; select it
again to reveal that tab. Close the tab from its ✕ in the reader header or from the tab strip, and
float or split the tab with the sidebar's own controls. Inside the reader:

- **Add ebook** picks a file with the file dialog. You can also drop a file anywhere on the overlay.
- **Library** returns to the shelf; a row reopens the book at the position you left.
- **Contents** toggles the table of contents; the chapter list highlights the current chapter.
- **‹ ›** move one chapter; `A−` / `A+` change the text size.
- `←` / `→` move between chapters while the reader has focus; `Ctrl/⌘+F` or the ⌕ button opens an
  in-chapter find bar with match count, previous/next and range highlighting (no DOM rewriting, so
  the chapter keeps rendering from React).
- In-book links work: an anchor scrolls inside the chapter, a link to another chapter of the same
  book opens it at the right anchor, and anything outside the book opens in the browser.

## What it reads

- EPUB 2 and EPUB 3: the navigation document or the NCX provides chapter titles; chapter images are
  resolved from inside the archive.
- Plain text and Markdown: decoded as UTF-8, falling back to GB18030/GBK/Big5 for legacy Chinese
  files. A text file with at least three chapter headings (`第一章`, `Chapter 1`, `## Title`) is split
  into chapters.

## Searching and downloading

The shelf's search bar is a generic web search: Baidu first, Bing when Baidu answers with a captcha.
Results are de-duplicated and ranked so reading pages come first — 小说/章节/目录/全集/全文/在线阅读/
txt/epub signals, known platform domains and chapter markers score up, while encyclopedia, Q&A, forum
and social pages score down. `PLATFORMS` in `index.js` maps 起点 / 纵横 / 17K / 晋江 / 番茄 / 七猫 / 红袖 /
潇湘 / 刺猬猫 / 咪咕 / 掌阅 / QQ阅读 / 塔读 domains to their names, and a row shows which site it is.

Direct platform search was measured and is not available: 起点 answers with an anti-bot challenge,
纵横/红袖/七猫/塔读/咪咕/掌阅 render results in JavaScript, 17K redirects, 番茄's search API needs a
signature, and both Baidu and Bing ignore `site:` for these domains. What the plugin can do is find the
pages with a normal search and collect their readable text, which is what 抓取正文 does. **打开页面** opens the result in the browser.
Results never leave the app: **抓取正文** collects the book itself into a `.txt` on the shelf, and the
search bar's ⤓ control (**从网址导入**) does the same for any table-of-contents or chapter URL you
paste. Collection is bounded and polite — one request every ~350 ms, at most 30 chapters per import
(12 from a search result), 4 MB of text, three consecutive failures stop the run, and a 目录 page
keeps its chapter titles as headings so the reader's chapter navigation and progress still work.
Pages that refuse non-browser clients (403) or carry no article-sized text report that instead of
saving junk. **下载** appears only when the resolved link is itself an EPUB or text file (readable formats only): Baidu's results are
almost always pages (forums, reading sites, net-disk shares) that expose no direct file, so most
books are found here and downloaded in the browser. Page scanning is still attempted for a direct
link, and a failure names the reason instead of failing silently.

Searches and downloads run in the Host half behind `/ebook-api/`, so the page never makes a
cross-origin request. Downloads are capped at 40 MB, private addresses are refused, and a link is
only fetched when you press its button. The plugin does not bypass paywalls, logins or net-disk
sharing pages: it opens those in your browser instead. Respect the copyright of what you download.

## Where the files go

Books are parsed in this browser and stored in its IndexedDB (`dsh-ebook-reader`); reading positions and
text size are kept in localStorage under `dsh-ebook-reader:*`. Nothing is uploaded, and opening a book
makes no model request. Removing the bundle does not delete the stored books; clear the site storage to
remove them.

## Install

Install this directory through **Plugins** > **Add plugin** (or `plugin_manager`
`install_bundle`). The bundle declares `engines.dsh: ^0.4.0-rc.1`, the version it was written against.
