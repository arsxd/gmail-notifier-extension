/**
 * Lightweight watcher for open Gmail tabs and PWA windows.
 * 1. Detects newly inserted unread inbox rows (tr.zE) for immediate processing.
 * 2. Watches <title> changes as a fallback when viewing non-inbox folders/threads.
 */

(() => {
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
    // Folder, search, and conversation titles can contain unrelated numbers.
    const match = title.trim().match(/^inbox(?:\s+\(([\d,]+)\))?(?:\s+-|$)/i);
    return match ? Number((match[1] || '0').replaceAll(',', '')) : null;
  }

  // An app icon is shared across windows. Only the last focused installed
  // window writes to it, even while another Gmail tab receives mail.
  const appMode = window.matchMedia?.('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)');
  const badgeId = typeof navigator.setAppBadge === 'function' ? crypto.randomUUID() : null;
  let ownsBadge = false;
  let pageActive = true;
  let settingsCache;
  let cachedCounts = {};
  let accountIndex = getAccountIndex();
  let lastSync;
  let mailLink, mailObserver;
  let observedCount, resolvedCount;

  // Search results and conversations have no inbox count in their titles.
  // Observe only Gmail's Mail control, never unread labels or search rows.
  function readLiveCount() {
    if (!mailLink?.isConnected) {
      mailObserver?.disconnect();
      mailLink = document.querySelector('[role="link"][aria-label^="Mail,"], a[aria-label^="Mail,"]');
      if (mailLink) {
        mailObserver ??= new MutationObserver(() => refreshBadge());
        mailObserver.observe(mailLink, {attributes:true, attributeFilter:['aria-label']});
      }
    }
    const match = mailLink?.getAttribute('aria-label')?.match(/^Mail,\s*([\d,]+) unread messages?$/i);
    return match ? Number(match[1].replaceAll(',', '')) : parseTitleUnread(document.title);
  }

  function detachMailLink() {
    mailObserver?.disconnect();
    mailLink = null;
  }

  function updateAppBadge(count, force = false) {
    if (!ownsBadge || !appMode?.matches || !chrome.runtime?.id) return;
    const enabled = isEnabled && settingsCache?.pwaBadge !== false;
    if (enabled && !Number.isSafeInteger(count)) return;
    const n = enabled ? Math.max(0, count) : 0;
    if (!force && n === lastKnownAppBadge) return;
    lastKnownAppBadge = n;
    const failed = () => {
      if (lastKnownAppBadge === n) lastKnownAppBadge = null;
    };
    try {
      const pending = n === 0 && navigator.clearAppBadge
        ? navigator.clearAppBadge() : navigator.setAppBadge(n);
      pending.catch(failed);
    } catch { failed(); }
  }

  function refreshBadge(force = false) {
    if (!ownsBadge || !appMode?.matches) return;
    if (!isEnabled || settingsCache?.pwaBadge === false) {
      detachMailLink();
      updateAppBadge(0, force);
      return;
    }
    const live = readLiveCount();
    // Refocusing an unchanged title must not undo a more recent mailbox check.
    if (live !== observedCount || resolvedCount == null) {
      observedCount = live;
      resolvedCount = live ?? resolvedCount ?? cachedCounts[accountIndex];
    }
    updateAppBadge(resolvedCount, force);
  }

  function claimBadge() {
    if (!pageActive || !badgeId || !settingsCache || !appMode?.matches || !chrome.runtime?.id) return;
    if (!ownsBadge) {
      ownsBadge = true;
      chrome.storage.local.set({gmailBadgeOwner: badgeId}).catch(() => { ownsBadge = false; });
    }
    refreshBadge(true);
  }

  function releaseBadge() {
    if (!ownsBadge || !chrome.runtime?.id) return;
    ownsBadge = false;
    detachMailLink();
    chrome.storage.local.remove('gmailBadgeOwner').catch(() => {});
  }

  function readCounts(states) {
    lastSync = states?.[accountIndex]?.lastSuccessAt;
    cachedCounts = {};
    for (const [index,state] of Object.entries(states || {})) {
      if (state.status !== 'error') cachedCounts[index] = state.unreadCount;
    }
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
    const dateEl = row.querySelector('td.xW span[title], td.xW [aria-label]');
    const dateTitle = dateEl?.getAttribute('title') || dateEl?.getAttribute('aria-label') || '';
    const parsedDateMs = dateTitle ? Date.parse(dateTitle) : Number.NaN;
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
      key: `${baseKey}|${summary.slice(0, 120)}`,
      authorName,
      authorEmail,
      title,
      summary,
      isImportant,
      issuedMs: Number.isFinite(parsedDateMs) ? parsedDateMs : null,
      link: threadId
        ? `https://mail.google.com/mail/u/${getAccountIndex()}/#inbox/${threadId}`
        : `https://mail.google.com/mail/u/${getAccountIndex()}/#inbox`
    };
  }

  // Track enabled state locally and disconnect observers completely while paused
  let isEnabled = false;
  let bodyObserver = null;
  let headObserver = null;
  let lastHeadNotifyAt = 0;
  let lastKnownAppBadge = null;
  function watchesAccount(settings) {
    return settings?.enabled !== false && (settings?.accounts || [0]).includes(getAccountIndex());
  }

  // Gmail toggles classes throughout the page on hover and focus. Only
  // message rows need attribute history. Keep child-list discovery for SPA navigation.
  function watchRow(row) {
    bodyObserver.observe(row, {
      attributes: true, attributeOldValue: true, attributeFilter: ['class']
    });
  }

  function startObservers() {
    if (bodyObserver && document.body) {
      bodyObserver.observe(document.body, { childList: true, subtree: true });
      document.querySelectorAll('tr').forEach(watchRow);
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
    clearPendingRows();
  }

  function applySettings(settings) {
    settingsCache = settings;
    const next = watchesAccount(settings);
    if (next === isEnabled) return;
    isEnabled = next;
    if (isEnabled) {
      seedVisibleRows();
      startObservers();
    } else {
      stopObservers();
    }
  }

  function checkAccount() {
    const next = getAccountIndex();
    if (!settingsCache || next === accountIndex) return;
    accountIndex = next;
    lastSync = observedCount = resolvedCount = undefined;
    detachMailLink();
    seenRowKeys.clear();
    clearPendingRows();
    suppressUntil = Date.now() + 2500;
    applySettings(settingsCache);
    refreshBadge(true);
  }

  window.addEventListener('focus', () => { checkAccount(); claimBadge(); });
  window.addEventListener('pagehide', () => { pageActive = false; releaseBadge(); });
  window.addEventListener('pageshow', event => { pageActive = true; if (event.persisted) claimBadge(); });
  appMode?.addEventListener('change', () => appMode.matches ? claimBadge() : releaseBadge());

  chrome.storage.local.get(['settings', 'accountStates'], ({ settings, accountStates }) => {
    readCounts(accountStates);
    applySettings(settings || {});
    claimBadge();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.gmailBadgeOwner && badgeId && appMode?.matches) {
      const owner = changes.gmailBadgeOwner.newValue;
      ownsBadge = owner === badgeId;
      if (!ownsBadge) detachMailLink();
      if (!owner) claimBadge();
      else if (ownsBadge) refreshBadge();
    }
    const previousCount = cachedCounts[accountIndex];
    const previousSync = lastSync;
    if (changes.settings) applySettings(changes.settings.newValue || {});
    if (changes.accountStates) {
      readCounts(changes.accountStates.newValue);
      const count = cachedCounts[accountIndex];
      if (Number.isSafeInteger(count) && (previousCount !== count || lastSync > (previousSync || 0))) {
        resolvedCount = count;
      }
    }
    if (changes.settings || changes.accountStates) refreshBadge();
  });

  // Track known unread rows so initial load & folder navigation never replay old emails
  const seenRowKeys = new Set();
  const pendingRows = new Map();
  function clearPendingRows() {
    for (const meta of pendingRows.values()) meta.observer.disconnect();
    pendingRows.clear();
  }
  let hasSeededInitial = false;
  let suppressUntil = Date.now() + 5000;

  function seedVisibleRows() {
    const rows = document.querySelectorAll('tr.zE');
    if (rows.length > 0 || document.querySelector('div[role="main"]')) {
      hasSeededInitial = true;
    }
    rows.forEach((row) => {
      seenRowKeys.add(extractRowData(row).key);
    });
  }

  window.addEventListener('online', () => {
    if (!isEnabled || !chrome.runtime?.id) return;
    chrome.runtime.sendMessage({type:'GMAIL_TAB_ACTIVITY',accountIndex:getAccountIndex()})
      .catch(() => { if (!chrome.runtime?.id) stopObservers(); });
  });

  window.addEventListener('hashchange', () => {
    checkAccount();
    if (!isEnabled) return;
    suppressUntil = Date.now() + 2500;
    clearPendingRows();
    setTimeout(seedVisibleRows, 800);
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

      const clearPendingRow = (row) => {
        const meta = pendingRows.get(row);
        if (meta?.observer) meta.observer.disconnect();
        pendingRows.delete(row);
      };

      const processUnreadRow = (row, shouldNotify) => {
        if (!row.isConnected || !row.classList.contains('zE')) {
          clearPendingRow(row);
          return true;
        }
        const data = extractRowData(row);
        // Skip incomplete placeholder rows that haven't rendered a sender or subject yet
        if (!data.authorEmail && data.title === '(No subject)') return false;
        clearPendingRow(row);

        const dedupKey = data.key;
        if (seenRowKeys.has(dedupKey)) return true;
        if (seenRowKeys.size > 300) {
          const oldest = seenRowKeys.values().next().value;
          seenRowKeys.delete(oldest);
        }
        seenRowKeys.add(dedupKey);

        if (!shouldNotify) return true;
        if (data.issuedMs && Date.now() - data.issuedMs > 15 * 60 * 1000) return true;

        try {
          chrome.runtime.sendMessage({
            type: 'INSTANT_EMAIL_DETECTED',
            accountIndex: getAccountIndex(),
            email: data
          }).catch(() => { if (!chrome.runtime.id) stopObservers(); });
        } catch {
          // Extension context invalidated
        }
        return true;
      };

      const handleUnreadRow = (row, bulkRender = false) => {
        if (!isEnabled) return;
        const shouldNotify = hasSeededInitial && !isSuppressed && canNotifyView && !bulkRender;
        // Try synchronously first (avoids Chrome's background-tab setTimeout throttling up to 60s)
        if (!processUnreadRow(row, shouldNotify)) {
          if (pendingRows.size > 50) {
            clearPendingRows();
          }
          if (!pendingRows.has(row)) {
            const rowObserver = new MutationObserver(() => {
              processUnreadRow(row, shouldNotify);
            });
            rowObserver.observe(row, { childList: true, subtree: true, characterData: true });
            pendingRows.set(row, { observer: rowObserver });
            setTimeout(() => {
              if (isEnabled && pendingRows.get(row)?.observer === rowObserver) {
                processUnreadRow(row, shouldNotify);
              }
            }, 80);
          }
        }
      };

      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          const target = mutation.target;
          if (target?.nodeType === 1 && target.tagName === 'TR') {
            if (target.classList.contains('zE') === /\bzE\b/.test(mutation.oldValue || '') &&
                target.classList.contains('yO') === /\byO\b/.test(mutation.oldValue || '')) continue;
            if (target.classList.contains('zE')) {
              if (!hasSeededInitial) seededThisBatch = true;
              handleUnreadRow(target);
            } else if (target.classList.contains('yO')) {
              const d = extractRowData(target);
              seenRowKeys.delete(d.key);
            }
          }
          continue;
        }

        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;

          let rows = null;
          if (node.tagName === 'TR') {
            watchRow(node);
            if (!node.classList.contains('zE')) continue;
            rows = [node];
          } else if (typeof node.querySelectorAll === 'function') {
            if (!node.childElementCount) continue;
            rows = [];
            for (const row of node.querySelectorAll('tr')) {
              watchRow(row);
              if (row.classList.contains('zE')) rows.push(row);
            }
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
            handleUnreadRow(row, bulkRender);
          }
        }
      }

      if (seededThisBatch) {
        hasSeededInitial = true;
      }
    });
  }

  // 2. Lightweight <title> fallback observer
  let lastTitle = document.title;
  let lastCount = parseTitleUnread(lastTitle);

  function onHeadChange() {
    checkAccount();
    if (!isEnabled) return;
    const nextTitle = document.title;
    if (nextTitle === lastTitle) return;

    const nextCount = parseTitleUnread(nextTitle);
    const prevCount = lastCount;
    lastTitle = nextTitle;
    if (nextCount !== null) {
      lastCount = nextCount;
    }
    refreshBadge();
    if (nextCount !== null && nextCount === prevCount) return;
    const changed = nextCount !== null && prevCount !== null;
    const now = Date.now();
    if (!changed && now - lastHeadNotifyAt < 300) return;
    lastHeadNotifyAt = now;

    // Multiple tabs may observe the same transition. Reconcile with Gmail once
    // instead of applying the same delta to the shared unread count repeatedly.
    try {
      chrome.runtime.sendMessage({
        type: 'GMAIL_TAB_ACTIVITY',
        accountIndex: getAccountIndex(),
        force: changed
      }).catch(() => { if (!chrome.runtime.id) stopObservers(); });
    } catch {
      stopObservers();
    }
  }

  if (document.head) {
    headObserver = new MutationObserver(onHeadChange);
  }

})();
