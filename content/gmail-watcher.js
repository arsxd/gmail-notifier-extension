/**
 * Lightweight watcher for open Gmail tabs and PWA windows.
 * 1. Detects newly inserted unread inbox rows (tr.zE) for 0ms instant notifications.
 * 2. Watches <title> changes as a fallback when viewing non-inbox folders/threads.
 */

(() => {
  const IGNORED_HASH_PREFIXES = [
    '#sent',
    '#drafts',
    '#scheduled',
    '#outbox',
    '#spam',
    '#trash',
    '#snoozed',
    '#category/promotions',
    '#category/social',
    '#category/updates',
    '#category/forums'
  ];

  function getAccountIndex() {
    const match = location.pathname.match(/\/mail\/u\/(\d+)/);
    return match ? Number.parseInt(match[1], 10) : 0;
  }

  function isNotifiableView() {
    const hash = (location.hash || '#inbox').toLowerCase();
    // Only treat Inbox / Primary views as notifiable so archived/filtered labels (#all, #label/*) never alert
    return (
      hash === '' ||
      hash === '#inbox' ||
      hash.startsWith('#inbox/') ||
      hash === '#category/primary' ||
      hash.startsWith('#category/primary/')
    );
  }

  function parseTitleUnread(title) {
    const match = title.match(/\((\d+)\)/);
    if (match) return Number.parseInt(match[1], 10);
    // Only treat missing (N) as 0 when clearly on an Inbox list title; otherwise unknown (null)
    if (/^inbox\b/i.test(title.trim())) return 0;
    return null;
  }

  function detectImportance(row) {
    const marker = row.querySelector('[aria-label*="Important" i], [data-tooltip*="Important" i]');
    if (!marker) return null; // ambiguous
    const checked = marker.getAttribute('aria-checked') ?? marker.getAttribute('aria-pressed');
    if (checked === 'true') return true;
    if (checked === 'false') return false;
    const label = (marker.getAttribute('aria-label') || marker.getAttribute('data-tooltip') || '').toLowerCase();
    if (label.includes('not important')) return false;
    if (label.includes('important')) return true;
    return null;
  }

  function extractRowData(row) {
    const senderEl = row.querySelector('span[email]');
    const subjectEl = row.querySelector('.bog') || row.querySelector('.y6 span');
    const snippetEl = row.querySelector('.y2');
    const threadEl = row.querySelector('[data-legacy-thread-id]') || row;
    const isImportant = detectImportance(row);

    const authorEmail = senderEl?.getAttribute('email') || '';
    const authorName =
      senderEl?.getAttribute('name') || senderEl?.textContent?.trim() || authorEmail || 'Gmail';
    const title = subjectEl?.textContent?.trim() || '(No subject)';
    const rawSnippet = snippetEl?.textContent?.trim() || '';
    const summary = rawSnippet.replace(/^[\s\-–—]+/, '').trim();
    const threadId = threadEl?.getAttribute?.('data-legacy-thread-id') || '';
    const baseKey = threadId || `${authorEmail.toLowerCase()}|${title}`;

    return {
      key: baseKey,
      replyKey: `${baseKey}|${summary.slice(0, 40)}`,
      authorName,
      authorEmail,
      title,
      summary,
      isImportant,
      link: threadId
        ? `https://mail.google.com/mail/u/${getAccountIndex()}/#inbox/${threadId}`
        : `https://mail.google.com/mail/u/${getAccountIndex()}/#inbox`
    };
  }

  // Track enabled state locally and disconnect observers completely while paused
  let isEnabled = true;
  let bodyObserver = null;
  let headObserver = null;
  let lastHeadNotifyAt = 0;

  function startObservers() {
    if (bodyObserver && document.body) {
      bodyObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class']
      });
    }
    if (headObserver && document.head) {
      headObserver.observe(document.head, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }
  }

  function stopObservers() {
    bodyObserver?.disconnect();
    headObserver?.disconnect();
  }

  try {
    chrome.storage.local.get('settings', ({ settings }) => {
      if (settings && typeof settings.enabled === 'boolean') {
        isEnabled = settings.enabled;
        if (!isEnabled) {
          stopObservers();
        }
      }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.settings?.newValue) {
        const nextEnabled = changes.settings.newValue.enabled !== false;
        if (nextEnabled !== isEnabled) {
          isEnabled = nextEnabled;
          if (isEnabled) {
            seedVisibleRows();
            startObservers();
          } else {
            stopObservers();
          }
        }
      }
    });
  } catch {
    // Ignore
  }

  // Track known unread rows so initial load & folder navigation never replay old emails
  const seenRowKeys = new Set();
  const pendingRows = new Map(); // Weak/small map of incomplete TR -> { shouldNotify, trackKey }
  let hasSeededInitial = false;
  let suppressUntil = Date.now() + 2500;

  function seedVisibleRows() {
    const rows = document.querySelectorAll('tr.zE');
    if (rows.length > 0 || document.querySelector('[role="main"]')) {
      hasSeededInitial = true;
    }
    rows.forEach((row) => {
      seenRowKeys.add(extractRowData(row).key);
    });
  }

  seedVisibleRows();

  window.addEventListener('hashchange', () => {
    suppressUntil = Date.now() + 1800;
    pendingRows.clear();
    setTimeout(seedVisibleRows, 600);
  });

  // 1. Instant DOM row observer
  if (document.body) {
    bodyObserver = new MutationObserver((mutations) => {
      if (!isEnabled) return;
      const now = Date.now();
      const isSuppressed = now < suppressUntil;
      if (!hasSeededInitial && !isSuppressed) {
        hasSeededInitial = true;
      }
      const canNotifyView = isNotifiableView();
      let seededThisBatch = false;

      const processUnreadRow = (row, shouldNotify, trackKey = 'key') => {
        if (!row.isConnected || !row.classList.contains('zE')) {
          pendingRows.delete(row);
          return true;
        }
        const data = extractRowData(row);
        // Skip incomplete placeholder rows that haven't rendered a sender or subject yet
        if (!data.authorEmail && data.title === '(No subject)') return false;
        pendingRows.delete(row);

        const dedupKey = data[trackKey] || data.key;
        if (seenRowKeys.has(dedupKey)) return true;
        if (seenRowKeys.size > 300) {
          const oldest = seenRowKeys.values().next().value;
          seenRowKeys.delete(oldest);
        }
        seenRowKeys.add(dedupKey);

        if (!shouldNotify) return true;

        try {
          chrome.runtime.sendMessage({
            type: 'INSTANT_EMAIL_DETECTED',
            accountIndex: getAccountIndex(),
            email: data
          });
        } catch {
          // Extension context invalidated
        }
        return true;
      };

      const handleUnreadRow = (row, bulkRender = false, trackKey = 'key') => {
        if (!isEnabled) return;
        const shouldNotify = hasSeededInitial && !isSuppressed && canNotifyView && !bulkRender;
        // Try synchronously first (avoids Chrome's background-tab setTimeout throttling up to 60s)
        if (!processUnreadRow(row, shouldNotify, trackKey)) {
          if (pendingRows.size > 50) pendingRows.clear();
          pendingRows.set(row, { shouldNotify, trackKey });
          setTimeout(() => processUnreadRow(row, shouldNotify, trackKey), 80);
        }
      };

      // Re-check any previously incomplete rows that just received child mutations
      if (pendingRows.size > 0) {
        for (const [row, meta] of [...pendingRows.entries()]) {
          processUnreadRow(row, meta.shouldNotify, meta.trackKey);
        }
      }

      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          const target = mutation.target;
          if (target?.nodeType === 1 && target.tagName === 'TR') {
            if (target.classList.contains('zE')) {
              if (!hasSeededInitial) seededThisBatch = true;
              handleUnreadRow(target, false, 'replyKey');
            } else if (target.classList.contains('yO') && seenRowKeys.size > 0) {
              const d = extractRowData(target);
              seenRowKeys.delete(d.key);
              seenRowKeys.delete(d.replyKey);
            }
          }
          continue;
        }

        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;

          let rows = null;
          if (node.tagName === 'TR') {
            if (!node.classList.contains('zE')) continue;
            rows = [node];
          } else if (
            node.tagName === 'TBODY' ||
            node.tagName === 'TABLE' ||
            node.getAttribute?.('role') === 'main' ||
            (node.tagName === 'DIV' && node.firstElementChild?.tagName === 'TABLE')
          ) {
            rows = node.querySelectorAll('tr.zE');
          } else {
            continue;
          }

          if (rows.length === 0) continue;

          // If Gmail rendered its first batch or re-rendered a bulk list (>3 rows), seed without notifying
          const bulkRender = rows.length > 3;
          if (!hasSeededInitial) {
            seededThisBatch = true;
          }

          for (const row of rows) {
            handleUnreadRow(row, bulkRender, 'key');
          }
        }
      }

      if (seededThisBatch) {
        hasSeededInitial = true;
      }
    });

    bodyObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });
  }

  // 2. Lightweight <title> fallback observer
  let lastTitle = document.title;
  let lastCount = parseTitleUnread(lastTitle);

  function onHeadChange() {
    if (!isEnabled) return;
    const nextTitle = document.title;
    if (nextTitle === lastTitle) return;

    const nextCount = parseTitleUnread(nextTitle);
    const prevCount = lastCount;
    lastTitle = nextTitle;
    if (nextCount !== null) {
      lastCount = nextCount;
    }

    // Missing count (e.g. navigated to a conversation thread): don't wipe badge to 0; trigger check
    const now = Date.now();
    if (nextCount === null) {
      if (now - lastHeadNotifyAt < 300) return;
      lastHeadNotifyAt = now;
      try {
        chrome.runtime.sendMessage({
          type: 'GMAIL_TAB_ACTIVITY',
          accountIndex: getAccountIndex()
        });
      } catch {
        // Extension context invalidated
      }
      return;
    }

    const decreased = prevCount !== null && nextCount < prevCount;
    const increasedOrUnread = (prevCount !== null && nextCount > prevCount) || nextCount > 0;

    if (!decreased && !increasedOrUnread) return;
    if (now - lastHeadNotifyAt < 300) return;
    lastHeadNotifyAt = now;

    try {
      if (decreased) {
        chrome.runtime.sendMessage({
          type: 'GMAIL_TITLE_COUNT',
          accountIndex: getAccountIndex(),
          unreadCount: nextCount
        });
      } else {
        chrome.runtime.sendMessage({
          type: 'GMAIL_TAB_ACTIVITY',
          accountIndex: getAccountIndex()
        });
      }
    } catch {
      // Extension context invalidated
    }
  }

  if (document.head) {
    headObserver = new MutationObserver(onHeadChange);
  }

  if (isEnabled) {
    startObservers();
  }
})();
