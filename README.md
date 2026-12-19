# Flipbook Library

1. Put PDF / EPUB files in `lib/`.
2. List each one in `lib/books.json` (`title`, `author`, `file`, `type`, optional `cover`).
   `type` = hardcover | softcover | magazine | newspaper
3. Optional: add `assets/audio/flip.mp3` for page-turn sound, and cover images in `assets/img/`.
4. Run a local server (browsers block file:// fetches):
   `python3 -m http.server 8000` then open http://localhost:8000

## Reader features
Thumbnails, table of contents, full-text search (PDF), bookmarks, autoplay,
share link to a page (#page=N), download, print, zoom (Ctrl+wheel), light/dark
theme, resume last page, keyboard: arrows, Home/End, + / -, F for full screen.
