# Flipbook Library

1. Put PDF / EPUB files in `lib/`.
2. List each one in `lib/books.json` (`title`, `author`, `file`, `type`, optional `cover`).
   `type` = hardcover | softcover | magazine | newspaper | spiral
3. Optional: add `assets/audio/flip.mp3` for page-turn sound, and cover images in `assets/img/`.
4. Run a local server (browsers block file:// fetches):
   `python -m http.server 8000` (Windows) or `python3 -m http.server 8000` (Linux/macOS), then open http://localhost:8000. Do not double-click `index.html`; browsers block JSON/PDF requests from `file://` pages.

If the library fails to load, open `http://localhost:8000/lib/books.json` directly. You should see a JSON array containing your book records. The library now displays the exact loading error instead of a generic message.

## Reader features
Thumbnails, table of contents, full-text search (PDF), bookmarks, autoplay,
share link to a page (#page=N), download, print, zoom (Ctrl+wheel), light/dark
theme, resume last page, keyboard: arrows, Home/End, + / -, F for full screen.

## v3 additions
`js/config.js` global settings (hide buttons, translate UI, backgrounds, autoplay speed),
`js/extras.js` share dialog with iframe embed code (`?embed=1`), print page range,
single/double page view, clickable PDF links, background switcher, local reading stats.
