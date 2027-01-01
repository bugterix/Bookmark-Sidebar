# Bookmark-Sidebar
Repository for my little Chrome Extension.

Link to Chrome Web Store:
https://chromewebstore.google.com/detail/bookmark-sidebar/fkkffmapcioidibligmpholkmcikbgea?authuser=0&hl=de

# Bookmark Sidebar 1.3.0

Technical cleanup, no visual redesign.

- Manifest V3, no third-party libraries or network calls.
- Minimal permissions: bookmarks, sidePanel, favicon, storage, clipboardWrite, contextMenus.
- Platform-specific context menu sizing (approximation, not Chrome native menu).
- Folder outline 18 px; rows 28 px; chevrons 17 px; hover #007AFF.
- 13 Chrome UI languages, automatic light/dark, manual toolbar icon preference.
- Persistent expanded folders and scroll position, with debounced writes.
- Tree keyboard navigation: arrows, Home/End, Enter/Space, Shift+F10.
- Permanent Chrome bookmark roots and managed nodes protected from edit/delete.
- URL opening rejects unsupported schemes; failures are surfaced.
- The icon context menu is updated without deleting unrelated menu entries.

Unpacked installation: replace existing extension directory contents and reload at chrome://extensions.

Note: No cross-platform browser UI tests were run; Chrome native menu visuals cannot be replicated exactly.
