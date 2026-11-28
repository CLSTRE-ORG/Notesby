// File: src/components/editor/editor-client.ts
// ============================================================
// Notesby — Zen Studio Editor Client State Machine
// Handles contenteditable canvas, slash commands, floating toolbar,
// zero-drop autosave + localStorage draft recovery, cover/inline
// image uploads, marked parser, word counts, and publish state.
// ============================================================

import { renderMarkdown } from '@/lib/markdown';

interface DraftSnapshot {
  title: string;
  subtitle: string;
  content: string;
  category: string;
  coverImage: string | null;
  savedAt: number;
}

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const AUTOSAVE_DEBOUNCE_MS = 700;
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|avif|gif|svg)$/i;

function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_EXT_REGEX.test(file.name || '');
}

export function initZenEditor() {
  // DOM Elements
  const editorRoot = document.getElementById('zen-editor-root');
  if (!editorRoot) return;
  if (editorRoot.dataset.initialized === 'true') return;
  editorRoot.dataset.initialized = 'true';

  const noteId = editorRoot.dataset.noteId || '';
  const initialStatus = editorRoot.dataset.initialStatus || 'draft';
  const initialCoverImage = editorRoot.dataset.initialCoverImage || '';
  const initialHasUnpublishedChanges = editorRoot.dataset.hasUnpublishedChanges === 'true';
  let serverUpdatedAtMs = editorRoot.dataset.updatedAt
    ? Date.parse(editorRoot.dataset.updatedAt) || 0
    : 0;

  const titleInput = document.getElementById('note-title') as HTMLTextAreaElement | null;
  const subtitleInput = document.getElementById('note-subtitle') as HTMLTextAreaElement | null;
  const contentEditable = document.getElementById('note-content') as HTMLDivElement | null;
  const categorySelect = document.getElementById('note-category') as HTMLSelectElement | null;
  const toolbar = document.getElementById('editor-toolbar');
  const backLink = document.querySelector<HTMLAnchorElement>('.zen-back-link');

  const publishBtn = document.getElementById('publish-btn') as HTMLButtonElement | null;
  const publishText = publishBtn?.querySelector('.zen-publish-text');
  const unpublishBtn = document.getElementById('unpublish-btn') as HTMLButtonElement | null;
  const publishedBadge = document.getElementById('published-status-badge') as HTMLElement | null;
  const saveStatusEl = document.getElementById('save-status');
  const saveTextEl = saveStatusEl?.querySelector('.zen-save-text');
  const statsCounter = document.getElementById('stats-counter');
  const slashMenu = document.getElementById('slash-menu');

  const coverFileInput = document.getElementById('cover-file-input') as HTMLInputElement | null;
  const coverPreviewWrapper = document.getElementById('cover-preview-wrapper');
  const coverPreviewImg = document.getElementById('cover-preview-img') as HTMLImageElement | null;
  const coverActions = coverPreviewWrapper?.querySelector(
    '.zen-cover-actions'
  ) as HTMLElement | null;
  const coverErrorState = document.getElementById('cover-error-state');
  const fallbackChangeCoverBtn = document.getElementById('fallback-change-cover-btn');
  const fallbackRemoveCoverBtn = document.getElementById('fallback-remove-cover-btn');
  const addCoverBtn = document.getElementById('add-cover-btn');
  const changeCoverBtn = document.getElementById('change-cover-btn');
  const removeCoverBtn = document.getElementById('remove-cover-btn');
  const inlineImageInput = document.getElementById('inline-image-input') as HTMLInputElement | null;
  const toolbarImageBtn = document.getElementById('toolbar-image-btn');

  // Cover Loading State Elements
  const coverUploadingCard = document.getElementById('cover-uploading-card');
  const coverLoadingBg = document.getElementById('cover-loading-bg');
  const coverUploadStatus = document.getElementById('cover-upload-status');
  const coverUploadMeta = document.getElementById('cover-upload-meta');
  const coverOverlayLoading = document.getElementById('cover-overlay-loading');
  const coverOverlayStatus = document.getElementById('cover-overlay-status');
  const coverOverlayMeta = document.getElementById('cover-overlay-meta');

  // View Mode Elements
  const modeWriteBtn = document.getElementById('mode-write-btn');
  const modePreviewBtn = document.getElementById('mode-preview-btn');
  const writePane = document.getElementById('write-pane');
  const previewPane = document.getElementById('preview-pane');
  const previewTitle = document.getElementById('preview-title');
  const previewSubtitle = document.getElementById('preview-subtitle');
  const previewReadingTime = document.getElementById('preview-reading-time');
  const previewCoverFigure = document.getElementById('preview-cover-figure');
  const previewCoverImg = document.getElementById('preview-cover-img') as HTMLImageElement | null;
  const previewBody = document.getElementById('preview-body');

  // Persistent State Management
  const DRAFT_STORAGE_KEY = `notesby:draft:${noteId}`;
  let currentStatus = initialStatus;
  let currentCoverImage: string | null = initialCoverImage || null;
  let hasUnpublishedChanges = initialHasUnpublishedChanges;
  let hasUnsavedChanges = false;
  let saveVersion = 0;
  let saveTimeout: ReturnType<typeof setTimeout> | null = null;
  let inFlightSave: Promise<boolean> | null = null;
  let activeViewMode: 'write' | 'preview' = 'write';

  // Bidirectional HTML to Markdown Serializer
  function htmlToMarkdown(html: string): string {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    function nodeToMd(node: Node): string {
      if (node.nodeType === Node.TEXT_NODE) {
        return (node.textContent || '').replace(/\u00A0/g, ' ');
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const el = node as HTMLElement;
      // Ignore temporary upload placeholders so transient UI never leaks into saved Markdown
      if (el.getAttribute('data-uploading') === 'true') {
        return '';
      }

      const tag = el.tagName.toLowerCase();
      const children = Array.from(el.childNodes).map(nodeToMd).join('');

      switch (tag) {
        case 'h1': {
          const text = children.replace(/\n+/g, ' ').trim();
          return text ? `\n\n# ${text}\n\n` : '';
        }
        case 'h2': {
          const text = children.replace(/\n+/g, ' ').trim();
          return text ? `\n\n## ${text}\n\n` : '';
        }
        case 'h3': {
          const text = children.replace(/\n+/g, ' ').trim();
          return text ? `\n\n### ${text}\n\n` : '';
        }
        case 'h4': {
          const text = children.replace(/\n+/g, ' ').trim();
          return text ? `\n\n#### ${text}\n\n` : '';
        }
        case 'p':
          return children.trim() ? `\n\n${children.trim()}\n\n` : '\n\n';
        case 'blockquote':
          return children.trim() ? `\n\n> ${children.trim().replace(/\n+/g, '\n> ')}\n\n` : '';
        case 'ul':
          return children.trim() ? `\n\n${children.trim()}\n\n` : '';
        case 'ol':
          return children.trim() ? `\n\n${children.trim()}\n\n` : '';
        case 'li': {
          const isParentOl = el.parentElement?.tagName.toLowerCase() === 'ol';
          if (isParentOl) {
            const index = Array.from(el.parentElement?.children || []).indexOf(el) + 1;
            return `${index}. ${children.trim()}\n`;
          }
          return `- ${children.trim()}\n`;
        }
        case 'strong':
        case 'b':
          return children.trim() ? `**${children}**` : children;
        case 'em':
        case 'i':
          return children.trim() ? `*${children}*` : children;
        case 'code':
          if (el.parentElement?.tagName.toLowerCase() === 'pre') {
            return children;
          }
          return children ? `\`${children}\`` : '';
        case 'pre':
          return `\n\n\`\`\`\n${el.textContent || ''}\n\`\`\`\n\n`;
        case 'hr':
          return '\n\n---\n\n';
        case 'a': {
          const href = el.getAttribute('href') || '#';
          const label = children.trim();
          return label ? `[${label}](${href})` : '';
        }
        case 'img': {
          const src = (el.getAttribute('src') || '').trim();
          if (!src || src.startsWith('blob:')) return '';
          const alt = (el.getAttribute('alt') || '').replace(/[[\]]/g, '');
          return `\n\n![${alt}](${src})\n\n`;
        }
        case 'br':
          return '\n';
        case 'div':
          return `\n${children}\n`;
        default:
          return children;
      }
    }

    const rawMd = Array.from(doc.body.childNodes).map(nodeToMd).join('');
    return rawMd.replace(/\n{3,}/g, '\n\n').trim();
  }

  function getDraftSnapshot(): DraftSnapshot {
    return {
      title: titleInput?.value.trim() || 'Untitled Note',
      subtitle: subtitleInput?.value.trim() || '',
      content: htmlToMarkdown(contentEditable?.innerHTML || ''),
      category: categorySelect?.value || 'Essays',
      coverImage: currentCoverImage,
      savedAt: Date.now(),
    };
  }

  function writeLocalDraftBackup(snapshot: DraftSnapshot) {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  function clearLocalDraftBackup() {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function readLocalDraftBackup(): DraftSnapshot | null {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<DraftSnapshot>;
      if (typeof parsed.savedAt !== 'number') return null;
      return {
        title: typeof parsed.title === 'string' ? parsed.title : 'Untitled Note',
        subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
        content: typeof parsed.content === 'string' ? parsed.content : '',
        category: typeof parsed.category === 'string' ? parsed.category : 'Essays',
        coverImage: typeof parsed.coverImage === 'string' ? parsed.coverImage : null,
        savedAt: parsed.savedAt,
      };
    } catch {
      return null;
    }
  }

  // Auto-resize textareas dynamically
  function autoResize(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }

  [titleInput, subtitleInput].forEach((el) => {
    if (!el) return;
    autoResize(el);
    el.addEventListener('input', () => autoResize(el));
  });

  function applyCoverImageUI(url: string | null) {
    currentCoverImage = url && url.trim() !== '' ? url.trim() : null;
    if (currentCoverImage) {
      if (coverErrorState) coverErrorState.style.display = 'none';
      if (coverActions) coverActions.style.display = 'flex';
      if (coverPreviewImg) {
        coverPreviewImg.style.display = 'block';
        coverPreviewImg.src = currentCoverImage;
      }
      if (coverPreviewWrapper) coverPreviewWrapper.style.display = 'block';
      if (addCoverBtn) addCoverBtn.style.display = 'none';
      if (previewCoverImg) previewCoverImg.src = currentCoverImage;
      if (previewCoverFigure) previewCoverFigure.style.display = 'block';
    } else {
      if (coverPreviewWrapper) coverPreviewWrapper.style.display = 'none';
      if (coverErrorState) coverErrorState.style.display = 'none';
      if (coverPreviewImg) {
        coverPreviewImg.removeAttribute('src');
        coverPreviewImg.style.display = 'none';
      }
      if (previewCoverImg) previewCoverImg.removeAttribute('src');
      if (previewCoverFigure) previewCoverFigure.style.display = 'none';
      if (addCoverBtn) addCoverBtn.style.display = 'inline-flex';
    }
  }

  function applyDraftToDOM(snapshot: {
    title: string;
    subtitle?: string | null;
    content: string;
    category: string;
    coverImage?: string | null;
  }) {
    if (titleInput) {
      titleInput.value = snapshot.title === 'Untitled Note' ? '' : snapshot.title;
      autoResize(titleInput);
    }
    if (subtitleInput) {
      subtitleInput.value = snapshot.subtitle || '';
      autoResize(subtitleInput);
    }
    if (categorySelect && snapshot.category) {
      categorySelect.value = snapshot.category;
    }
    if (contentEditable) {
      contentEditable.innerHTML = snapshot.content ? renderMarkdown(snapshot.content) : '';
    }
    applyCoverImageUI(snapshot.coverImage ?? null);
    updateStats();
  }

  // Calculate word count & reading time from live contenteditable
  function updateStats() {
    const text = (contentEditable?.innerText || '').trim();
    if (!text) {
      const statsStr = '0 words · 1 min read';
      if (statsCounter) statsCounter.textContent = statsStr;
      if (previewReadingTime) previewReadingTime.textContent = statsStr;
      return;
    }
    const words = text.split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(1, Math.ceil(words / 220));
    const statsStr = `${words} words · ${minutes} min read`;
    if (statsCounter) statsCounter.textContent = statsStr;
    if (previewReadingTime) previewReadingTime.textContent = statsStr;
  }

  // Update publish button UI with persistent state
  function updatePublishBtnUI() {
    if (!publishBtn || !publishText) return;

    if (currentStatus === 'published') {
      if (publishedBadge) publishedBadge.style.display = 'inline-flex';
      if (unpublishBtn) unpublishBtn.style.display = 'inline-flex';

      if (hasUnpublishedChanges) {
        publishBtn.style.display = 'inline-flex';
        publishBtn.className = 'zen-publish-btn zen-publish-btn--unsaved';
        publishText.textContent = 'Publish changes';
      } else {
        publishBtn.style.display = 'none';
      }
    } else {
      if (publishedBadge) publishedBadge.style.display = 'none';
      if (unpublishBtn) unpublishBtn.style.display = 'none';
      publishBtn.style.display = 'inline-flex';
      publishBtn.className = 'zen-publish-btn';
      publishText.textContent = 'Publish Note';
    }
  }

  // Update save status indicator
  function setSaveStatus(status: 'saving' | 'saved' | 'error' | 'pending') {
    if (!saveStatusEl || !saveTextEl) return;
    saveStatusEl.className = 'zen-save-status';

    if (status === 'saving') {
      saveStatusEl.classList.add('zen-save-status--saving');
      saveTextEl.textContent = 'Saving...';
    } else if (status === 'saved') {
      saveStatusEl.classList.add('zen-save-status--saved');
      saveTextEl.textContent = 'Saved to cloud';
    } else if (status === 'error') {
      saveStatusEl.classList.add('zen-save-status--error');
      saveTextEl.textContent = 'Save failed';
    } else {
      saveTextEl.textContent = 'Unsaved changes';
    }
  }

  // Mark changes dirty (persistent until saved / published)
  function markDirty() {
    saveVersion += 1;
    hasUnsavedChanges = true;
    writeLocalDraftBackup(getDraftSnapshot());

    if (currentStatus === 'published' && !hasUnpublishedChanges) {
      hasUnpublishedChanges = true;
      editorRoot?.setAttribute('data-has-unpublished-changes', 'true');
      updatePublishBtnUI();
    }
  }

  // Serialized, zero-drop cloud save — never discards edits made while a save is in flight
  function performSave(): Promise<boolean> {
    if (inFlightSave) {
      return inFlightSave;
    }

    const runSaveLoop = async (): Promise<boolean> => {
      let lastSucceeded = true;

      while (true) {
        const versionBeingSaved = saveVersion;
        const snapshot = getDraftSnapshot();
        setSaveStatus('saving');

        try {
          const res = await fetch(`/api/notes/${noteId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: snapshot.title,
              subtitle: snapshot.subtitle,
              content: snapshot.content,
              category: snapshot.category,
              coverImage: snapshot.coverImage,
            }),
          });

          if (res.ok) {
            const data = await res.json();
            if (data.note?.updatedAt) {
              serverUpdatedAtMs = Date.parse(data.note.updatedAt) || Date.now();
              editorRoot?.setAttribute(
                'data-updated-at',
                new Date(serverUpdatedAtMs).toISOString()
              );
            } else {
              serverUpdatedAtMs = Date.now();
            }

            if (data.note?.hasUnpublishedChanges) {
              hasUnpublishedChanges = true;
              editorRoot?.setAttribute('data-has-unpublished-changes', 'true');
              updatePublishBtnUI();
            }

            lastSucceeded = true;

            // If new edits arrived while this request was in flight, loop and save them immediately
            if (saveVersion > versionBeingSaved) {
              continue;
            }

            hasUnsavedChanges = false;
            clearLocalDraftBackup();
            setSaveStatus('saved');
            break;
          } else {
            lastSucceeded = false;
            setSaveStatus('error');
            break;
          }
        } catch {
          lastSucceeded = false;
          setSaveStatus('error');
          break;
        }
      }

      return lastSucceeded;
    };

    inFlightSave = runSaveLoop().finally(() => {
      inFlightSave = null;
    });

    return inFlightSave;
  }

  // Cancel any pending debounce timer and wait until all edits are persisted to PostgreSQL
  async function flushPendingSave(): Promise<boolean> {
    if (saveTimeout) {
      clearTimeout(saveTimeout);
      saveTimeout = null;
    }

    if (inFlightSave) {
      await inFlightSave;
    }

    if (hasUnsavedChanges) {
      return performSave();
    }

    return true;
  }

  function queueAutoSave() {
    markDirty();
    setSaveStatus('pending');
    updateStats();
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
      saveTimeout = null;
      void performSave();
    }, AUTOSAVE_DEBOUNCE_MS);
  }

  // Keepalive flush on tab close / navigation / backgrounding
  function sendKeepaliveBackup() {
    if (!hasUnsavedChanges || !noteId) return;
    const snapshot = getDraftSnapshot();
    writeLocalDraftBackup(snapshot);

    try {
      void fetch(`/api/notes/${noteId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: snapshot.title,
          subtitle: snapshot.subtitle,
          content: snapshot.content,
          category: snapshot.category,
          coverImage: snapshot.coverImage,
        }),
        keepalive: true,
      });
    } catch {
      // localStorage backup remains intact for recovery on next open
    }
  }

  // Intercept Back to Dashboard link so pending edits are always flushed before navigating
  backLink?.addEventListener('click', async (e) => {
    if (!hasUnsavedChanges && !inFlightSave) return;
    e.preventDefault();
    const targetHref = backLink.href;
    await flushPendingSave();
    window.location.href = targetHref;
  });

  window.addEventListener('pagehide', sendKeepaliveBackup);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      sendKeepaliveBackup();
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (hasUnsavedChanges) {
      sendKeepaliveBackup();
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // Guard against browser Back/Forward cache restoring stale empty HTML
  window.addEventListener('pageshow', async (e) => {
    if (!e.persisted || !noteId) return;
    try {
      const res = await fetch(`/api/notes/${noteId}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.note) return;

      const latestServerMs = Date.parse(data.note.updatedAt) || 0;
      const localDraft = readLocalDraftBackup();

      if (localDraft && localDraft.savedAt > latestServerMs + 500) {
        applyDraftToDOM(localDraft);
        markDirty();
        await flushPendingSave();
      } else {
        serverUpdatedAtMs = latestServerMs;
        currentStatus = data.note.status;
        hasUnpublishedChanges = Boolean(data.note.hasUnpublishedChanges);
        hasUnsavedChanges = false;
        applyDraftToDOM(data.note);
        updatePublishBtnUI();
        setSaveStatus('saved');
      }
    } catch {
      // Non-fatal; keep existing DOM
    }
  });

  titleInput?.addEventListener('input', queueAutoSave);
  subtitleInput?.addEventListener('input', queueAutoSave);
  categorySelect?.addEventListener('change', queueAutoSave);

  // ── Robust Block Formatting & Toolbar Active State ─────────────────────────
  const BLOCK_TAGS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre']);
  type SupportedBlockTag = 'h2' | 'h3' | 'blockquote' | 'p';

  function isRangeInsideEditor(range: Range | null): boolean {
    if (!range || !contentEditable) return false;
    return contentEditable.contains(range.commonAncestorContainer);
  }

  function getEditorSelectionRange(): Range | null {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    return isRangeInsideEditor(range) ? range.cloneRange() : null;
  }

  function hasAncestorTag(node: Node | null, tags: string[]): boolean {
    if (!contentEditable || !node || !contentEditable.contains(node)) return false;
    let current: Node | null = node;
    while (current && current !== contentEditable) {
      if (
        current.nodeType === Node.ELEMENT_NODE &&
        tags.includes((current as HTMLElement).tagName.toLowerCase())
      ) {
        return true;
      }
      current = current.parentNode;
    }
    return false;
  }

  function getDirectChildBlock(node: Node | null, offset = 0): HTMLElement | null {
    if (!contentEditable || !node || !contentEditable.contains(node)) return null;

    if (node === contentEditable) {
      const candidate =
        contentEditable.childNodes[offset] ||
        contentEditable.childNodes[Math.max(0, offset - 1)] ||
        null;
      if (
        candidate &&
        candidate.nodeType === Node.ELEMENT_NODE &&
        BLOCK_TAGS.has((candidate as HTMLElement).tagName.toLowerCase())
      ) {
        return candidate as HTMLElement;
      }
      return null;
    }

    let current: Node | null = node;
    while (current && current.parentNode !== contentEditable) {
      current = current.parentNode;
    }
    if (
      current &&
      current.nodeType === Node.ELEMENT_NODE &&
      BLOCK_TAGS.has((current as HTMLElement).tagName.toLowerCase())
    ) {
      return current as HTMLElement;
    }
    return null;
  }

  /**
   * Unwrap Chromium-injected <span style="font-size:...;font-weight:600"> and <font>
   * wrappers that occur when Backspace/Delete merges blocks in contentEditable.
   * Ensures WYSIWYG never lies about what is actually an H2/H3 vs a plain paragraph.
   */
  function sanitizeBrowserStyleGarbage() {
    if (!contentEditable) return;

    const styledNodes = contentEditable.querySelectorAll<HTMLElement>(
      'span, font, [style]:not([data-uploading="true"])'
    );
    if (styledNodes.length === 0) return;

    const selection = window.getSelection();
    const savedNode = selection?.anchorNode || null;
    const savedOffset = selection?.anchorOffset || 0;
    const shouldRestoreCaret = Boolean(
      selection && selection.isCollapsed && savedNode && contentEditable.contains(savedNode)
    );

    let mutated = false;
    styledNodes.forEach((el) => {
      if (el.getAttribute('data-uploading') === 'true') return;
      const tag = el.tagName.toLowerCase();

      if (tag === 'span' || tag === 'font') {
        const parent = el.parentNode;
        if (!parent) return;
        while (el.firstChild) {
          parent.insertBefore(el.firstChild, el);
        }
        el.remove();
        mutated = true;
      } else if (el.hasAttribute('style')) {
        el.removeAttribute('style');
        mutated = true;
      }
    });

    if (
      mutated &&
      shouldRestoreCaret &&
      selection &&
      savedNode &&
      contentEditable.contains(savedNode)
    ) {
      try {
        const range = document.createRange();
        const maxOffset =
          savedNode.nodeType === Node.TEXT_NODE
            ? (savedNode.textContent || '').length
            : savedNode.childNodes.length;
        range.setStart(savedNode, Math.min(savedOffset, maxOffset));
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      } catch {
        // Non-fatal; keep browser caret
      }
    }
  }

  function getClosestListItem(node: Node | null): HTMLLIElement | null {
    if (!contentEditable || !node || !contentEditable.contains(node)) return null;
    let current: Node | null = node;
    while (current && current !== contentEditable) {
      if (
        current.nodeType === Node.ELEMENT_NODE &&
        (current as HTMLElement).tagName.toLowerCase() === 'li'
      ) {
        return current as HTMLLIElement;
      }
      current = current.parentNode;
    }
    return null;
  }

  function setCaretInElement(el: HTMLElement, atEnd = true) {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();

    if (el.childNodes.length === 0) {
      el.appendChild(document.createElement('br'));
    }

    if (
      el.childNodes.length === 1 &&
      el.firstChild?.nodeType === Node.ELEMENT_NODE &&
      (el.firstChild as HTMLElement).tagName.toLowerCase() === 'br'
    ) {
      range.setStart(el, 0);
      range.collapse(true);
    } else if (atEnd) {
      range.selectNodeContents(el);
      range.collapse(false);
    } else {
      range.setStart(el, 0);
      range.collapse(true);
    }

    selection.removeAllRanges();
    selection.addRange(range);
    contentEditable?.focus();
  }

  function ensureBlockHasContent(el: HTMLElement) {
    const hasNonEmptyChild = Array.from(el.childNodes).some((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        return (child.textContent || '').length > 0;
      }
      return child.nodeType === Node.ELEMENT_NODE;
    });
    if (!hasNonEmptyChild) {
      el.innerHTML = '';
      el.appendChild(document.createElement('br'));
    }
  }

  function splitBlockOnBrAroundNode(block: HTMLElement, anchorNode: Node): HTMLElement {
    const brs = Array.from(block.childNodes).filter(
      (n) => n.nodeType === Node.ELEMENT_NODE && (n as HTMLElement).tagName.toLowerCase() === 'br'
    );
    if (brs.length === 0) return block;

    // If the only <br> is a trailing placeholder at the end of a single-line block, do not split
    const nonTrailingBr = Array.from(block.childNodes).some((n, idx, arr) => {
      if (n.nodeType !== Node.ELEMENT_NODE || (n as HTMLElement).tagName.toLowerCase() !== 'br') {
        return false;
      }
      return idx < arr.length - 1;
    });
    if (!nonTrailingBr) return block;

    // Group direct childNodes of block into lines split by <br>
    const lines: Node[][] = [[]];
    let targetLineIndex = 0;

    Array.from(block.childNodes).forEach((child) => {
      if (
        child.nodeType === Node.ELEMENT_NODE &&
        (child as HTMLElement).tagName.toLowerCase() === 'br'
      ) {
        lines.push([]);
      } else {
        const lineIdx = lines.length - 1;
        lines[lineIdx].push(child);
        if (child === anchorNode || (child.contains && child.contains(anchorNode))) {
          targetLineIndex = lineIdx;
        }
      }
    });

    // Drop trailing empty line caused by a final placeholder <br>
    if (lines.length > 1 && lines[lines.length - 1].length === 0) {
      lines.pop();
      if (targetLineIndex >= lines.length) {
        targetLineIndex = lines.length - 1;
      }
    }

    if (lines.length <= 1) return block;

    const parent = block.parentNode;
    if (!parent) return block;

    let targetEl: HTMLElement = block;
    lines.forEach((lineNodes, idx) => {
      const p = document.createElement('p');
      lineNodes.forEach((n) => p.appendChild(n));
      ensureBlockHasContent(p);
      parent.insertBefore(p, block);
      if (idx === targetLineIndex) {
        targetEl = p;
      }
    });

    block.remove();
    return targetEl;
  }

  function wrapBareInlineRun(node: Node): HTMLElement | null {
    if (!contentEditable || !contentEditable.contains(node)) return null;

    let topInline: Node = node;
    while (topInline.parentNode && topInline.parentNode !== contentEditable) {
      topInline = topInline.parentNode;
    }
    if (topInline.parentNode !== contentEditable) return null;

    const isBlockOrBr = (n: Node | null): boolean => {
      if (!n || n.nodeType !== Node.ELEMENT_NODE) return false;
      const t = (n as HTMLElement).tagName.toLowerCase();
      return BLOCK_TAGS.has(t) || t === 'br' || t === 'ul' || t === 'ol' || t === 'hr';
    };

    // Walk backward and forward to grab the contiguous inline line
    let start: Node = topInline;
    while (start.previousSibling && !isBlockOrBr(start.previousSibling)) {
      start = start.previousSibling;
    }

    const run: Node[] = [];
    let cursor: Node | null = start;
    while (cursor && !isBlockOrBr(cursor)) {
      run.push(cursor);
      cursor = cursor.nextSibling;
    }

    // Consume a single trailing <br> right after the bare inline run
    const trailingBr: HTMLElement | null =
      cursor &&
      cursor.nodeType === Node.ELEMENT_NODE &&
      (cursor as HTMLElement).tagName.toLowerCase() === 'br'
        ? (cursor as HTMLElement)
        : null;

    const p = document.createElement('p');
    contentEditable.insertBefore(p, run[0]);
    run.forEach((n) => p.appendChild(n));
    if (trailingBr) trailingBr.remove();
    ensureBlockHasContent(p);
    return p;
  }

  function unwrapListItemToBlock(li: HTMLLIElement, tagName: SupportedBlockTag): HTMLElement {
    const list = li.parentElement;
    const newEl = document.createElement(tagName);
    while (li.firstChild) {
      newEl.appendChild(li.firstChild);
    }
    ensureBlockHasContent(newEl);

    if (!list || !list.parentNode) return newEl;

    const siblings = Array.from(list.children);
    const index = siblings.indexOf(li);
    const afterItems = siblings.slice(index + 1);

    li.remove();

    if (index === 0) {
      list.parentNode.insertBefore(newEl, list);
      if (list.children.length === 0) list.remove();
    } else if (afterItems.length === 0) {
      list.parentNode.insertBefore(newEl, list.nextSibling);
    } else {
      const trailingList = document.createElement(list.tagName.toLowerCase());
      afterItems.forEach((item) => trailingList.appendChild(item));
      list.parentNode.insertBefore(newEl, list.nextSibling);
      list.parentNode.insertBefore(trailingList, newEl.nextSibling);
    }

    return newEl;
  }

  function updateToolbarActiveStates() {
    if (!toolbar || !contentEditable) return;
    const range = getEditorSelectionRange();

    // If user dragged from the very end of one block into the next block, inspect the target block
    let inspectNode: Node | null = range ? range.startContainer : null;
    let inspectOffset = range ? range.startOffset : 0;
    if (
      range &&
      !range.collapsed &&
      range.startContainer.nodeType === Node.TEXT_NODE &&
      range.startOffset === (range.startContainer.textContent || '').length &&
      range.endContainer !== range.startContainer
    ) {
      inspectNode = range.endContainer;
      inspectOffset = range.endOffset;
    }

    const activeBlock = inspectNode ? getDirectChildBlock(inspectNode, inspectOffset) : null;
    const activeTag = activeBlock ? activeBlock.tagName.toLowerCase() : '';

    toolbar.querySelectorAll<HTMLElement>('.zen-format-btn').forEach((btn) => {
      const command = btn.getAttribute('data-command') || '';
      const value = (btn.getAttribute('data-value') || '').toLowerCase();
      if (!command) return;

      let isActive = false;
      if (range && inspectNode) {
        if (command === 'formatBlock') {
          isActive = activeTag === value;
        } else if (command === 'bold') {
          // Never falsely highlight Bold inside H1-H4 just because headings use font-weight: 600
          isActive = hasAncestorTag(inspectNode, ['strong', 'b']);
        } else if (command === 'italic') {
          isActive = hasAncestorTag(inspectNode, ['em', 'i']);
        } else if (command === 'insertUnorderedList') {
          isActive = hasAncestorTag(inspectNode, ['ul']);
        } else if (command === 'insertOrderedList') {
          isActive = hasAncestorTag(inspectNode, ['ol']);
        }
      }

      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function applyBlockFormat(
    targetTag: SupportedBlockTag,
    options: { toggle?: boolean } = { toggle: true }
  ) {
    if (!contentEditable) return;

    const selection = window.getSelection();
    let range = getEditorSelectionRange();

    // If editor has no active selection yet, place a fresh block or target the last block
    if (!range) {
      contentEditable.focus();
      const hasContent =
        (contentEditable.textContent || '').trim().length > 0 ||
        Boolean(contentEditable.querySelector('img, hr'));

      if (!hasContent) {
        contentEditable.innerHTML = '';
        const fresh = document.createElement(targetTag);
        fresh.appendChild(document.createElement('br'));
        contentEditable.appendChild(fresh);
        setCaretInElement(fresh, false);
        queueAutoSave();
        updateToolbarActiveStates();
        return;
      }

      const lastChild = contentEditable.lastElementChild as HTMLElement | null;
      if (lastChild && BLOCK_TAGS.has(lastChild.tagName.toLowerCase())) {
        setCaretInElement(lastChild, true);
      } else {
        const fresh = document.createElement(targetTag);
        fresh.appendChild(document.createElement('br'));
        contentEditable.appendChild(fresh);
        setCaretInElement(fresh, false);
        queueAutoSave();
        updateToolbarActiveStates();
        return;
      }
      range = getEditorSelectionRange();
    }

    if (!range) return;

    // Clean any browser-injected <span style> before promoting/demoting blocks
    sanitizeBrowserStyleGarbage();
    range = getEditorSelectionRange() || range;

    // If user dragged selection starting at the very end of the previous block into the next block,
    // target the block that actually holds the selected text
    let origNode = range.startContainer;
    let origOffset = range.startOffset;
    if (
      !range.collapsed &&
      range.startContainer.nodeType === Node.TEXT_NODE &&
      range.startOffset === (range.startContainer.textContent || '').length &&
      range.endContainer !== range.startContainer
    ) {
      origNode = range.endContainer;
      origOffset = range.endOffset;
    }

    // Case 1: Caret is directly on #note-content (e.g. empty canvas or between blocks)
    if (origNode === contentEditable) {
      const targetChild =
        contentEditable.childNodes[origOffset] ||
        contentEditable.childNodes[Math.max(0, origOffset - 1)] ||
        null;

      if (!targetChild) {
        const fresh = document.createElement(targetTag);
        fresh.appendChild(document.createElement('br'));
        contentEditable.appendChild(fresh);
        setCaretInElement(fresh, false);
        queueAutoSave();
        updateToolbarActiveStates();
        return;
      }

      if (
        targetChild.nodeType === Node.ELEMENT_NODE &&
        (targetChild as HTMLElement).tagName.toLowerCase() === 'br'
      ) {
        const fresh = document.createElement(targetTag);
        fresh.appendChild(document.createElement('br'));
        contentEditable.replaceChild(fresh, targetChild);
        setCaretInElement(fresh, false);
        queueAutoSave();
        updateToolbarActiveStates();
        return;
      }

      // Re-anchor inside targetChild and continue below
      const newRange = document.createRange();
      if (targetChild.nodeType === Node.TEXT_NODE) {
        newRange.setStart(targetChild, (targetChild.textContent || '').length);
      } else {
        newRange.selectNodeContents(targetChild);
        newRange.collapse(false);
      }
      selection?.removeAllRanges();
      selection?.addRange(newRange);
      range = newRange;
    }

    const anchorNode = range.startContainer;
    const anchorOffset = range.startOffset;

    // Case 2: Caret is inside a list item (<ul> / <ol>)
    const listItem = getClosestListItem(anchorNode);
    if (listItem) {
      const newEl = unwrapListItemToBlock(listItem, targetTag);
      setCaretInElement(newEl, true);
      queueAutoSave();
      updateToolbarActiveStates();
      return;
    }

    // Case 3: Direct block element or bare inline/text node directly inside #note-content
    let block = getDirectChildBlock(anchorNode);
    if (!block) {
      block = wrapBareInlineRun(anchorNode);
    }

    if (!block) {
      const fresh = document.createElement(targetTag);
      fresh.appendChild(document.createElement('br'));
      contentEditable.appendChild(fresh);
      setCaretInElement(fresh, false);
      queueAutoSave();
      updateToolbarActiveStates();
      return;
    }

    // If the block has multiple lines joined by <br>, split so only the active line is formatted
    block = splitBlockOnBrAroundNode(block, anchorNode);

    const currentTag = block.tagName.toLowerCase();
    const shouldToggleBack = options.toggle !== false && currentTag === targetTag;
    const nextTag: SupportedBlockTag = shouldToggleBack ? 'p' : targetTag;

    const newEl = document.createElement(nextTag);
    while (block.firstChild) {
      newEl.appendChild(block.firstChild);
    }
    ensureBlockHasContent(newEl);
    block.parentNode?.replaceChild(newEl, block);

    // Clean any lingering inline style wrappers inside the new block
    sanitizeBrowserStyleGarbage();

    // Restore exact caret position if the original text node lives inside newEl
    if (selection && anchorNode.nodeType === Node.TEXT_NODE && newEl.contains(anchorNode)) {
      const restored = document.createRange();
      const clampedOffset = Math.min(anchorOffset, (anchorNode.textContent || '').length);
      restored.setStart(anchorNode, clampedOffset);
      restored.collapse(true);
      selection.removeAllRanges();
      selection.addRange(restored);
      contentEditable.focus();
    } else {
      setCaretInElement(newEl, true);
    }

    queueAutoSave();
    updateToolbarActiveStates();
  }

  // Content Editable Input Handler
  contentEditable?.addEventListener('input', () => {
    sanitizeBrowserStyleGarbage();
    queueAutoSave();
    updateToolbarActiveStates();
  });

  function isCaretAtStartOfBlock(range: Range, block: HTMLElement): boolean {
    const beforeRange = document.createRange();
    beforeRange.setStart(block, 0);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    return beforeRange.toString().length === 0;
  }

  // Enter & Backspace polish for headings (exit H2/H3 into a clean <p>, Backspace demotes heading
  // cleanly instead of letting Chromium wrap it in <span style="font-size:28px;font-weight:600">)
  contentEditable?.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!contentEditable) return;
    const selection = window.getSelection();
    if (!selection || !selection.isCollapsed || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (!isRangeInsideEditor(range)) return;

    const block = getDirectChildBlock(range.startContainer, range.startOffset);
    if (!block) return;

    const tag = block.tagName.toLowerCase();

    // Pressing Enter inside H2 / H3 exits cleanly into a normal <p>
    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      (tag === 'h2' || tag === 'h3' || tag === 'h1' || tag === 'h4')
    ) {
      e.preventDefault();

      const blockText = (block.textContent || '').trim();
      if (!blockText) {
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        block.parentNode?.replaceChild(p, block);
        setCaretInElement(p, false);
        queueAutoSave();
        updateToolbarActiveStates();
        return;
      }

      // Extract any content after the caret into the new <p>
      const afterRange = document.createRange();
      afterRange.selectNodeContents(block);
      afterRange.setStart(range.startContainer, range.startOffset);
      const trailingFragment = afterRange.extractContents();

      ensureBlockHasContent(block);

      const nextP = document.createElement('p');
      nextP.appendChild(trailingFragment);
      ensureBlockHasContent(nextP);

      block.parentNode?.insertBefore(nextP, block.nextSibling);
      setCaretInElement(nextP, false);
      queueAutoSave();
      updateToolbarActiveStates();
      return;
    }

    // Pressing Backspace at the very start of a heading or blockquote cleanly converts it to <p>
    // (prevents Chromium from merging it into the previous <p> as a fake <span style="font-size:28px">)
    if (
      e.key === 'Backspace' &&
      (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'blockquote')
    ) {
      const text = (block.textContent || '').replace(/\u00A0/g, '').trim();
      if (text.length === 0 || isCaretAtStartOfBlock(range, block)) {
        e.preventDefault();
        const p = document.createElement('p');
        while (block.firstChild) {
          p.appendChild(block.firstChild);
        }
        ensureBlockHasContent(p);
        block.parentNode?.replaceChild(p, block);
        setCaretInElement(p, false);
        queueAutoSave();
        updateToolbarActiveStates();
      }
    }
  });

  // Markdown Auto-Formatting Shortcuts on Typing (e.g. "## " + Space, [link](url))
  contentEditable?.addEventListener('keyup', (e: KeyboardEvent) => {
    updateToolbarActiveStates();

    if (e.key === ' ' || e.key === 'Spacebar' || e.key === ')') {
      const selection = window.getSelection();
      if (!selection || !selection.isCollapsed) return;

      const node = selection.anchorNode;
      if (!node || node.nodeType !== Node.TEXT_NODE) return;

      const text = node.textContent || '';
      const offset = selection.anchorOffset;
      const prefix = text.slice(0, offset).replace(/\u00A0/g, ' ');

      // Live Link auto-formatting: [text](url) -> <a href="url">text</a>
      const linkMatch = /(^|\s)\[([^\]]+)\]\(((?:https?:\/\/|\/|mailto:)[^\s)]+)\)\s?$/.exec(
        prefix
      );
      if (linkMatch) {
        const leadingSpace = linkMatch[1];
        const linkText = linkMatch[2];
        const linkUrl = linkMatch[3];
        const matchLength = linkMatch[0].length - leadingSpace.length;
        const matchStartIndex = offset - matchLength;

        const a = document.createElement('a');
        a.href = linkUrl;
        a.textContent = linkText;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';

        node.textContent = text.slice(0, matchStartIndex);
        const trailingText = text.slice(offset);
        const trailingNode = document.createTextNode(trailingText || '\u00A0');

        if (node.parentNode) {
          const nextSibling = node.nextSibling;
          node.parentNode.insertBefore(a, nextSibling);
          node.parentNode.insertBefore(trailingNode, a.nextSibling);

          const newRange = document.createRange();
          newRange.setStart(trailingNode, trailingText ? 0 : 1);
          newRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(newRange);
        }

        queueAutoSave();
        return;
      }

      const consumePrefixAndFormat = (formatAction: () => void) => {
        const remainder = text.slice(offset);
        node.textContent = remainder;
        const resetRange = document.createRange();
        resetRange.setStart(node, 0);
        resetRange.collapse(true);
        selection.removeAllRanges();
        selection.addRange(resetRange);
        formatAction();
      };

      if (prefix === '## ') {
        consumePrefixAndFormat(() => applyBlockFormat('h2', { toggle: false }));
      } else if (prefix === '### ') {
        consumePrefixAndFormat(() => applyBlockFormat('h3', { toggle: false }));
      } else if (prefix === '> ') {
        consumePrefixAndFormat(() => applyBlockFormat('blockquote', { toggle: false }));
      } else if (prefix === '- ' || prefix === '* ') {
        consumePrefixAndFormat(() => {
          document.execCommand('insertUnorderedList', false);
          queueAutoSave();
          updateToolbarActiveStates();
        });
      } else if (prefix === '1. ') {
        consumePrefixAndFormat(() => {
          document.execCommand('insertOrderedList', false);
          queueAutoSave();
          updateToolbarActiveStates();
        });
      }
    }
  });

  document.addEventListener('selectionchange', updateToolbarActiveStates);

  // Formatting Toolbar Buttons (Exclude link & image buttons which have dedicated handlers)
  toolbar?.querySelectorAll('.zen-format-btn').forEach((btn) => {
    if (btn.id === 'link-btn' || btn.id === 'toolbar-image-btn') return;
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault(); // Preserve canvas focus
      const command = btn.getAttribute('data-command') || '';
      const value = (btn.getAttribute('data-value') || '').toLowerCase();
      if (!command) return;

      if (command === 'formatBlock') {
        if (value === 'h2' || value === 'h3' || value === 'blockquote' || value === 'p') {
          applyBlockFormat(value, { toggle: true });
        }
      } else {
        contentEditable?.focus();
        document.execCommand(command, false, value || undefined);
        queueAutoSave();
        updateToolbarActiveStates();
      }
    });
  });

  // Link Modal State & Actions
  let savedLinkRange: Range | null = null;
  let activeLinkAnchor: HTMLAnchorElement | null = null;

  function handleLinkAction() {
    const selection = window.getSelection();
    if (!selection) return;

    savedLinkRange = getEditorSelectionRange();

    // Check if within existing link
    activeLinkAnchor = null;
    let node: Node | null = selection.anchorNode;
    while (node && node !== contentEditable) {
      if (
        node.nodeType === Node.ELEMENT_NODE &&
        (node as HTMLElement).tagName.toLowerCase() === 'a'
      ) {
        activeLinkAnchor = node as HTMLAnchorElement;
        break;
      }
      node = node.parentNode;
    }

    const selectedText = selection.toString();
    const existingDetail = activeLinkAnchor
      ? {
          href: activeLinkAnchor.getAttribute('href') || '',
          text: activeLinkAnchor.textContent || '',
          targetBlank: activeLinkAnchor.getAttribute('target') === '_blank',
        }
      : null;

    window.dispatchEvent(
      new CustomEvent('notesby:open-link-modal', {
        detail: {
          selectedText,
          existingAnchor: existingDetail,
        },
      })
    );
  }

  // Handle link application or removal from LinkModal
  window.addEventListener('notesby:apply-link', (e: Event) => {
    const customEvent = e as CustomEvent<{
      text?: string;
      url: string;
      targetBlank?: boolean;
      remove?: boolean;
      isEdit?: boolean;
    }>;
    const { text, url, targetBlank, remove, isEdit } = customEvent.detail;

    const selection = window.getSelection();
    if (selection && savedLinkRange && isRangeInsideEditor(savedLinkRange)) {
      selection.removeAllRanges();
      selection.addRange(savedLinkRange);
    }

    if (remove && activeLinkAnchor) {
      const textNode = document.createTextNode(activeLinkAnchor.textContent || '');
      activeLinkAnchor.parentNode?.replaceChild(textNode, activeLinkAnchor);
      activeLinkAnchor = null;
      savedLinkRange = null;
      queueAutoSave();
      contentEditable?.focus();
      return;
    }

    if (isEdit && activeLinkAnchor) {
      activeLinkAnchor.setAttribute('href', url);
      if (text !== undefined) {
        activeLinkAnchor.textContent = text;
      }
      if (targetBlank) {
        activeLinkAnchor.setAttribute('target', '_blank');
        activeLinkAnchor.setAttribute('rel', 'noopener noreferrer');
      } else {
        activeLinkAnchor.removeAttribute('target');
        activeLinkAnchor.removeAttribute('rel');
      }
      activeLinkAnchor = null;
      savedLinkRange = null;
      queueAutoSave();
      contentEditable?.focus();
      return;
    }

    // Insert new link
    if (savedLinkRange && !savedLinkRange.collapsed && isRangeInsideEditor(savedLinkRange)) {
      document.execCommand('createLink', false, url);
      contentEditable?.querySelectorAll('a').forEach((a) => {
        if (a.getAttribute('href') === url) {
          if (text) a.textContent = text;
          if (targetBlank) {
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
          } else {
            a.removeAttribute('target');
            a.removeAttribute('rel');
          }
        }
      });
      savedLinkRange = null;
      queueAutoSave();
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.textContent = text || url;
      if (targetBlank) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }

      if (savedLinkRange && isRangeInsideEditor(savedLinkRange)) {
        savedLinkRange.insertNode(a);
        const spaceNode = document.createTextNode('\u00A0');
        a.parentNode?.insertBefore(spaceNode, a.nextSibling);

        const newRange = document.createRange();
        newRange.setStart(spaceNode, 1);
        newRange.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(newRange);
      } else {
        contentEditable?.appendChild(a);
      }
      savedLinkRange = null;
      queueAutoSave();
    }

    contentEditable?.focus();
  });

  window.addEventListener('notesby:close-link-modal', () => {
    contentEditable?.focus();
  });

  const linkBtn = document.getElementById('link-btn');
  linkBtn?.addEventListener('mousedown', (e) => {
    e.preventDefault();
    handleLinkAction();
  });

  // Inline Body Image Insertion Handlers
  let savedImageRange: Range | null = null;

  async function uploadAndInsertInlineImage(file: File, targetRange?: Range | null) {
    if (!contentEditable) return;

    if (!isSupportedImageFile(file)) {
      alert('Unsupported file type. Please upload a JPEG, PNG, WebP, AVIF, GIF, or SVG image.');
      return;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      alert('File size exceeds the 5 MB limit. Please choose a smaller image.');
      return;
    }

    // Insert clean visual placeholder inside #note-content so user sees upload progress immediately
    const placeholder = document.createElement('div');
    placeholder.className = 'zen-inline-upload-placeholder';
    placeholder.setAttribute('contenteditable', 'false');
    placeholder.setAttribute('data-uploading', 'true');
    placeholder.textContent = `Uploading ${file.name || 'image'}...`;

    const candidateRange =
      targetRange && isRangeInsideEditor(targetRange)
        ? targetRange
        : savedImageRange && isRangeInsideEditor(savedImageRange)
          ? savedImageRange
          : null;

    if (candidateRange) {
      candidateRange.collapse(false);
      candidateRange.insertNode(placeholder);
    } else {
      contentEditable.appendChild(placeholder);
    }
    savedImageRange = null;

    setSaveStatus('saving');
    const formData = new FormData();
    formData.append('image', file);
    formData.append('file', file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      let data: { url?: string; error?: string } | null = null;
      try {
        data = await res.json();
      } catch {
        const text = await res.text().catch(() => '');
        throw new Error(text || `Upload failed with status ${res.status}`);
      }

      if (res.ok && data?.url) {
        const img = document.createElement('img');
        img.src = data.url;
        img.alt = (file.name || 'image').replace(/\.[^/.]+$/, '');
        img.className = 'zen-body-image';

        const p = document.createElement('p');
        p.innerHTML = '<br>';

        if (placeholder.parentNode) {
          placeholder.parentNode.replaceChild(img, placeholder);
          img.parentNode?.insertBefore(p, img.nextSibling);
        } else {
          contentEditable.appendChild(img);
          contentEditable.appendChild(p);
        }

        // Move caret into the paragraph directly after the inserted image
        const selection = window.getSelection();
        if (selection) {
          const newRange = document.createRange();
          newRange.setStart(p, 0);
          newRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(newRange);
        }

        markDirty();
        updateStats();
        await flushPendingSave();
      } else {
        placeholder.remove();
        alert(data?.error || 'Failed to upload image.');
        setSaveStatus('error');
      }
    } catch (err: unknown) {
      placeholder.remove();
      alert(err instanceof Error ? err.message : 'Upload failed due to a network error.');
      setSaveStatus('error');
    }
  }

  function triggerInlineImageUpload() {
    savedImageRange = getEditorSelectionRange();
    inlineImageInput?.click();
  }

  toolbarImageBtn?.addEventListener('mousedown', () => {
    savedImageRange = getEditorSelectionRange();
  });

  toolbarImageBtn?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerInlineImageUpload();
    }
  });

  toolbarImageBtn?.addEventListener('click', () => {
    if (!savedImageRange) {
      savedImageRange = getEditorSelectionRange();
    }
    if (inlineImageInput && toolbarImageBtn.tagName.toLowerCase() !== 'label') {
      inlineImageInput.click();
    }
  });

  inlineImageInput?.addEventListener('click', () => {
    if (inlineImageInput) inlineImageInput.value = '';
  });

  inlineImageInput?.addEventListener('change', async () => {
    const file = inlineImageInput.files?.[0];
    if (!file) return;
    try {
      await uploadAndInsertInlineImage(file, savedImageRange);
    } finally {
      inlineImageInput.value = '';
    }
  });

  // Unified Paste Handler: Image paste first, then URL wrap / Markdown / plain text
  contentEditable?.addEventListener('paste', async (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          if (file) {
            await uploadAndInsertInlineImage(file, getEditorSelectionRange());
          }
          return;
        }
      }
    }

    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!text) return;

    // 1. If user has text selected and pastes a URL, wrap selected text in link
    const isUrl = /^https?:\/\/[^\s]+$/.test(text.trim());
    const selection = window.getSelection();
    if (isUrl && selection && !selection.isCollapsed && selection.rangeCount > 0) {
      document.execCommand('createLink', false, text.trim());
      contentEditable.querySelectorAll('a').forEach((a) => {
        if (!a.getAttribute('target')) {
          a.setAttribute('target', '_blank');
          a.setAttribute('rel', 'noopener noreferrer');
        }
      });
      queueAutoSave();
      return;
    }

    // 2. Check if pasted text contains Markdown indicators
    const hasMarkdown = /(?:#{1,6}\s+|>\s+|[-*]\s+|\d+\.\s+|```|\*\*|---|\[.+\]\(.+\))/m.test(text);

    if (hasMarkdown) {
      const parsedHtml = renderMarkdown(text);
      document.execCommand('insertHTML', false, parsedHtml);
    } else {
      const paragraphs = text.split(/\n\s*\n/).filter(Boolean);
      if (paragraphs.length > 1) {
        const html = paragraphs.map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
        document.execCommand('insertHTML', false, html);
      } else {
        document.execCommand('insertText', false, text);
      }
    }
    queueAutoSave();
  });

  // Open links in new tab on Cmd/Ctrl + Click, prevent default navigation in editor
  contentEditable?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const anchor = target.closest('a');
    if (anchor) {
      if (e.metaKey || e.ctrlKey) {
        window.open(anchor.href, '_blank', 'noopener,noreferrer');
      } else {
        e.preventDefault();
      }
    }
  });

  // Slash Command Popover Handling
  contentEditable?.addEventListener('keyup', (e) => {
    if (!slashMenu) return;
    const selection = window.getSelection();
    if (!selection || !selection.isCollapsed) {
      slashMenu.style.display = 'none';
      return;
    }

    const text = selection.anchorNode?.textContent || '';
    if (text.trim() === '/') {
      slashMenu.style.display = 'flex';
    } else if (e.key === 'Escape' || !text.includes('/')) {
      slashMenu.style.display = 'none';
    }
  });

  // Slash Menu Selection (use mousedown + preventDefault so focus never leaves #note-content)
  slashMenu?.querySelectorAll('.zen-slash-item').forEach((item) => {
    item.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const action = item.getAttribute('data-action');
      if (!contentEditable) return;

      const selection = window.getSelection();
      if (selection && selection.anchorNode && contentEditable.contains(selection.anchorNode)) {
        const anchorNode = selection.anchorNode;
        if (anchorNode.nodeType === Node.TEXT_NODE) {
          anchorNode.textContent = (anchorNode.textContent || '').replace(/^\s*\/\s*$/, '');
          const resetRange = document.createRange();
          resetRange.setStart(anchorNode, 0);
          resetRange.collapse(true);
          selection.removeAllRanges();
          selection.addRange(resetRange);
        }
      }

      slashMenu.style.display = 'none';

      if (action === 'h2') {
        applyBlockFormat('h2', { toggle: false });
        return;
      } else if (action === 'h3') {
        applyBlockFormat('h3', { toggle: false });
        return;
      } else if (action === 'quote') {
        applyBlockFormat('blockquote', { toggle: false });
        return;
      } else if (action === 'list') {
        document.execCommand('insertUnorderedList', false);
      } else if (action === 'divider') {
        document.execCommand('insertHorizontalRule', false);
      } else if (action === 'link') {
        handleLinkAction();
        return;
      } else if (action === 'image') {
        triggerInlineImageUpload();
        return;
      }

      contentEditable.focus();
      queueAutoSave();
      updateToolbarActiveStates();
    });
  });

  // View Mode Switching (Editor Canvas vs Reader View)
  function renderLivePreview() {
    const rawTitle = titleInput?.value.trim() || 'Untitled Note';
    const rawSubtitle = subtitleInput?.value.trim() || '';

    if (previewTitle) previewTitle.textContent = rawTitle;

    if (previewSubtitle) {
      if (rawSubtitle) {
        previewSubtitle.textContent = rawSubtitle;
        previewSubtitle.style.display = 'block';
      } else {
        previewSubtitle.style.display = 'none';
      }
    }

    if (previewCoverFigure && previewCoverImg) {
      if (currentCoverImage) {
        previewCoverImg.src = currentCoverImage;
        previewCoverFigure.style.display = 'block';
      } else {
        previewCoverFigure.style.display = 'none';
      }
    }

    if (previewBody && contentEditable) {
      const markdown = htmlToMarkdown(contentEditable.innerHTML || '');
      previewBody.innerHTML = markdown
        ? renderMarkdown(markdown)
        : '<p class="zen-preview-empty">Start writing to see preview...</p>';
    }
  }

  function setViewMode(mode: 'write' | 'preview') {
    activeViewMode = mode;

    if (mode === 'preview') {
      renderLivePreview();
      if (writePane) writePane.style.display = 'none';
      if (previewPane) previewPane.style.display = 'block';
      if (slashMenu) slashMenu.style.display = 'none';

      modeWriteBtn?.classList.remove('is-active');
      modeWriteBtn?.setAttribute('aria-selected', 'false');
      modePreviewBtn?.classList.add('is-active');
      modePreviewBtn?.setAttribute('aria-selected', 'true');
    } else {
      if (previewPane) previewPane.style.display = 'none';
      if (writePane) writePane.style.display = 'block';

      modePreviewBtn?.classList.remove('is-active');
      modePreviewBtn?.setAttribute('aria-selected', 'false');
      modeWriteBtn?.classList.add('is-active');
      modeWriteBtn?.setAttribute('aria-selected', 'true');

      contentEditable?.focus();
    }
  }

  modeWriteBtn?.addEventListener('click', () => setViewMode('write'));
  modePreviewBtn?.addEventListener('click', () => setViewMode('preview'));

  // Cover Image State & Logic
  if (coverPreviewImg) {
    coverPreviewImg.addEventListener('error', () => {
      if (
        currentCoverImage &&
        coverPreviewWrapper &&
        coverPreviewWrapper.style.display !== 'none'
      ) {
        coverPreviewImg.style.display = 'none';
        if (coverActions) coverActions.style.display = 'none';
        if (coverErrorState) coverErrorState.style.display = 'flex';
      }
    });

    coverPreviewImg.addEventListener('load', () => {
      if (
        currentCoverImage &&
        coverPreviewWrapper &&
        coverPreviewWrapper.style.display !== 'none'
      ) {
        coverPreviewImg.style.display = 'block';
        if (coverActions) coverActions.style.display = 'flex';
        if (coverErrorState) coverErrorState.style.display = 'none';
      }
    });
  }

  function formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  }

  async function uploadAndApplyCoverImage(file: File) {
    if (!isSupportedImageFile(file)) {
      alert('Unsupported file type. Please upload a JPEG, PNG, WebP, AVIF, GIF, or SVG image.');
      return;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      alert('File size exceeds the 5 MB limit. Please choose a smaller image.');
      return;
    }

    const isReplacement = Boolean(
      currentCoverImage && coverPreviewWrapper && coverPreviewWrapper.style.display !== 'none'
    );

    const localPreviewUrl = URL.createObjectURL(file);
    const fileNameStr = file.name.length > 28 ? `${file.name.slice(0, 25)}...` : file.name;
    const metaStr = `${fileNameStr} · ${formatFileSize(file.size)}`;

    // Set immediate loading state
    setSaveStatus('saving');
    if (isReplacement) {
      if (coverOverlayStatus) coverOverlayStatus.textContent = 'Uploading replacement...';
      if (coverOverlayMeta) coverOverlayMeta.textContent = metaStr;
      if (coverOverlayLoading) coverOverlayLoading.style.display = 'flex';
      if (coverActions) {
        coverActions.style.pointerEvents = 'none';
        coverActions.style.opacity = '0.35';
      }
    } else {
      if (addCoverBtn) addCoverBtn.style.display = 'none';
      if (coverLoadingBg) coverLoadingBg.style.backgroundImage = `url(${localPreviewUrl})`;
      if (coverUploadStatus) coverUploadStatus.textContent = 'Uploading cover image...';
      if (coverUploadMeta) coverUploadMeta.textContent = metaStr;
      if (coverUploadingCard) coverUploadingCard.style.display = 'flex';
    }

    const formData = new FormData();
    formData.append('image', file);
    formData.append('file', file);

    try {
      const uploadRes = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      let uploadData: { success?: boolean; url?: string; error?: string } | null = null;
      try {
        uploadData = await uploadRes.json();
      } catch {
        const text = await uploadRes.text().catch(() => '');
        throw new Error(text || `Server returned status ${uploadRes.status}`);
      }

      if (uploadRes.ok && uploadData?.url) {
        if (isReplacement) {
          if (coverOverlayStatus) coverOverlayStatus.textContent = 'Saving...';
        } else {
          if (coverUploadStatus) coverUploadStatus.textContent = 'Saving...';
        }

        applyCoverImageUI(uploadData.url);

        if (isReplacement) {
          coverOverlayLoading?.classList.add('zen-cover-overlay-loading--fade-out');
          setTimeout(() => {
            if (coverOverlayLoading) {
              coverOverlayLoading.style.display = 'none';
              coverOverlayLoading.classList.remove('zen-cover-overlay-loading--fade-out');
            }
            if (coverActions) {
              coverActions.style.pointerEvents = '';
              coverActions.style.opacity = '';
            }
          }, 240);
        } else {
          if (coverUploadingCard) coverUploadingCard.style.display = 'none';
          if (coverPreviewWrapper) {
            coverPreviewWrapper.style.display = 'block';
            coverPreviewWrapper.classList.add('zen-cover-preview--revealing');
            setTimeout(() => {
              coverPreviewWrapper.classList.remove('zen-cover-preview--revealing');
            }, 350);
          }
        }

        markDirty();
        await flushPendingSave();
      } else {
        alert(uploadData?.error || 'Failed to upload cover image.');
        setSaveStatus('error');
        if (isReplacement) {
          if (coverOverlayLoading) coverOverlayLoading.style.display = 'none';
          if (coverActions) {
            coverActions.style.pointerEvents = '';
            coverActions.style.opacity = '';
          }
        } else {
          if (coverUploadingCard) coverUploadingCard.style.display = 'none';
          if (addCoverBtn) addCoverBtn.style.display = 'inline-flex';
        }
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Upload failed due to a network error.');
      setSaveStatus('error');
      if (isReplacement) {
        if (coverOverlayLoading) coverOverlayLoading.style.display = 'none';
        if (coverActions) {
          coverActions.style.pointerEvents = '';
          coverActions.style.opacity = '';
        }
      } else {
        if (coverUploadingCard) coverUploadingCard.style.display = 'none';
        if (addCoverBtn) addCoverBtn.style.display = 'inline-flex';
      }
    } finally {
      URL.revokeObjectURL(localPreviewUrl);
      if (coverFileInput) coverFileInput.value = '';
    }
  }

  // Cover Image Buttons & Accessibility
  coverFileInput?.addEventListener('click', () => {
    if (coverFileInput) coverFileInput.value = '';
  });

  [addCoverBtn, changeCoverBtn, fallbackChangeCoverBtn].forEach((btn) => {
    btn?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        coverFileInput?.click();
      }
    });
    btn?.addEventListener('click', () => {
      if (btn.tagName.toLowerCase() !== 'label') {
        coverFileInput?.click();
      }
    });
  });

  fallbackRemoveCoverBtn?.addEventListener('click', () => {
    removeCoverBtn?.click();
  });

  coverFileInput?.addEventListener('change', async () => {
    const file = coverFileInput.files?.[0];
    if (!file) return;
    await uploadAndApplyCoverImage(file);
  });

  // Smooth cover removal without screen jump
  removeCoverBtn?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (!coverPreviewWrapper) return;

    coverPreviewWrapper.classList.add('zen-cover-preview--collapsing');

    setTimeout(async () => {
      coverPreviewWrapper.classList.remove('zen-cover-preview--collapsing');
      applyCoverImageUI(null);
      markDirty();
      await flushPendingSave();
    }, 280);
  });

  // ── Drag & Drop Image Support ───────────────────────────────────────────────
  const coverArea = document.getElementById('cover-area');

  // Prevent browser from navigating away on dropped files outside dropzones
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  // Cover area drag & drop
  if (coverArea) {
    coverArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      coverArea.classList.add('zen-cover-area--dragover');
    });

    ['dragleave', 'dragend', 'drop'].forEach((type) => {
      coverArea.addEventListener(type, (e) => {
        e.stopPropagation();
        coverArea.classList.remove('zen-cover-area--dragover');
      });
    });

    coverArea.addEventListener('drop', async (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file && isSupportedImageFile(file)) {
        await uploadAndApplyCoverImage(file);
      }
    });
  }

  // ContentEditable drag & drop
  if (contentEditable) {
    contentEditable.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    contentEditable.addEventListener('drop', async (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file && isSupportedImageFile(file)) {
        e.preventDefault();
        e.stopPropagation();
        let dropRange: Range | null = null;
        if ('caretRangeFromPoint' in document) {
          dropRange = (
            document as Document & {
              caretRangeFromPoint: (x: number, y: number) => Range | null;
            }
          ).caretRangeFromPoint(e.clientX, e.clientY);
        }
        await uploadAndInsertInlineImage(file, dropRange);
      }
    });
  }

  // Dedicated Unpublish Action
  unpublishBtn?.addEventListener('click', async () => {
    const confirmUnpublish = confirm(
      'This note is live on your publication. Do you want to unpublish it and revert to a draft?'
    );
    if (!confirmUnpublish) return;

    unpublishBtn.disabled = true;
    const span = unpublishBtn.querySelector('span');
    const origText = span?.textContent || 'Unpublish';
    if (span) span.textContent = 'Unpublishing...';

    await flushPendingSave();

    try {
      const res = await fetch('/api/notes/' + noteId + '/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unpublish' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        currentStatus = 'draft';
        hasUnpublishedChanges = false;
        editorRoot?.setAttribute('data-has-unpublished-changes', 'false');
        setSaveStatus('saved');
        if (saveTextEl) saveTextEl.textContent = 'Reverted to draft';
        updatePublishBtnUI();
      } else {
        alert(data.error || 'Failed to unpublish note');
        if (span) span.textContent = origText;
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Network error');
      if (span) span.textContent = origText;
    } finally {
      unpublishBtn.disabled = false;
    }
  });

  // Publish / Update Action
  publishBtn?.addEventListener('click', async () => {
    const canPublish =
      (currentStatus === 'published' && hasUnpublishedChanges) || currentStatus === 'draft';
    if (!canPublish) return;

    publishBtn.disabled = true;
    if (publishText) publishText.textContent = 'Publishing...';

    // Always sanitize and persist the latest live DOM snapshot immediately before publishing
    sanitizeBrowserStyleGarbage();
    markDirty();
    const saved = await flushPendingSave();
    if (!saved) {
      publishBtn.disabled = false;
      updatePublishBtnUI();
      return;
    }

    try {
      const res = await fetch('/api/notes/' + noteId + '/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish' }),
      });
      const data = await res.json();
      if (res.ok) {
        currentStatus = data.status;
        hasUnpublishedChanges = false;
        editorRoot?.setAttribute('data-has-unpublished-changes', 'false');
        setSaveStatus('saved');
        updatePublishBtnUI();
      } else {
        if (publishText) publishText.textContent = 'Error';
      }
    } catch {
      if (publishText) publishText.textContent = 'Error';
    } finally {
      publishBtn.disabled = false;
    }
  });

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    // Cmd/Ctrl + S: Force Save
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      markDirty();
      void flushPendingSave();
      return;
    }

    // Cmd/Ctrl + K: Insert / Edit Link
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      handleLinkAction();
      return;
    }

    // Cmd/Ctrl + P: Toggle View Mode (Editor / Reader View)
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      setViewMode(activeViewMode === 'write' ? 'preview' : 'write');
      return;
    }

    // Cmd/Ctrl + Z / Shift+Z: Undo / Redo
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      if (e.shiftKey) {
        e.preventDefault();
        document.execCommand('redo', false);
        queueAutoSave();
        return;
      }
      e.preventDefault();
      document.execCommand('undo', false);
      queueAutoSave();
      return;
    }

    // Cmd/Ctrl + Y: Redo
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      document.execCommand('redo', false);
      queueAutoSave();
      return;
    }
  });

  // Recover any unsynced localStorage draft newer than the server snapshot
  const pendingLocalDraft = readLocalDraftBackup();
  if (pendingLocalDraft && pendingLocalDraft.savedAt > serverUpdatedAtMs + 500) {
    const currentSnapshot = getDraftSnapshot();
    const differs =
      pendingLocalDraft.title !== currentSnapshot.title ||
      pendingLocalDraft.subtitle !== currentSnapshot.subtitle ||
      pendingLocalDraft.content !== currentSnapshot.content ||
      pendingLocalDraft.category !== currentSnapshot.category ||
      pendingLocalDraft.coverImage !== currentSnapshot.coverImage;

    if (differs) {
      applyDraftToDOM(pendingLocalDraft);
      markDirty();
      void flushPendingSave();
    } else {
      clearLocalDraftBackup();
    }
  } else if (pendingLocalDraft) {
    clearLocalDraftBackup();
  }

  // Initial Setup
  try {
    // Force semantic <b>/<i> tags rather than <span style="font-weight:bold"> in Chromium
    document.execCommand('styleWithCSS', false, 'false');
  } catch {
    // Ignore unsupported browsers
  }
  sanitizeBrowserStyleGarbage();
  updateStats();
  updatePublishBtnUI();
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initZenEditor);
  } else {
    initZenEditor();
  }
}
