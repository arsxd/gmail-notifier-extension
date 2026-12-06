/**
 * Generates crisp circular sender-initials PNG data URLs via OffscreenCanvas
 * for native macOS notification banners.
 */

const PALETTE = [
  '#D93025', // Red
  '#1A73E8', // Blue
  '#188038', // Green
  '#E37400', // Orange
  '#8430CE', // Purple
  '#007B83', // Teal
  '#C5221F', // Crimson
  '#3F51B5'  // Indigo
];

/**
 * Extract 1–2 uppercase initials from a sender display name or email.
 * @param {string} name
 * @returns {string}
 */
function getInitials(name) {
  const cleaned = (name || 'G').replace(/["'<>]/g, '').trim();
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || 'G';
}

/**
 * Deterministic color from string.
 * @param {string} str
 * @returns {string}
 */
function pickColor(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

/**
 * Convert ArrayBuffer to base64 string safely.
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Render a 128x128 circular avatar PNG data URL for a sender.
 * Falls back to null if OffscreenCanvas is unavailable.
 * @param {string} senderName
 * @param {string} [senderEmail]
 * @returns {Promise<string | null>}
 */
export async function createSenderAvatarUrl(senderName, senderEmail = '') {
  try {
    if (typeof OffscreenCanvas === 'undefined') return null;
    const size = 64;
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const bg = pickColor(senderEmail || senderName || 'gmail');
    const initials = getInitials(senderName || senderEmail);

    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, size / 2, size / 2 + 1);

    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const buffer = await blob.arrayBuffer();
    return `data:image/png;base64,${arrayBufferToBase64(buffer)}`;
  } catch {
    return null;
  }
}

/**
 * Render a 128x128 high-contrast badge displaying the OTP digits in large bold text.
 * @param {string} otp
 * @returns {Promise<string | null>}
 */
export async function createOtpBadgeUrl(otp) {
  try {
    if (typeof OffscreenCanvas === 'undefined' || !otp) return null;
    const size = 128;
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.roundRect(2, 2, size - 4, size - 4, 26);
    ctx.fillStyle = '#1A73E8';
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (otp.length >= 6) {
      const mid = Math.ceil(otp.length / 2);
      const top = otp.slice(0, mid);
      const bottom = otp.slice(mid);
      ctx.font = '800 52px -apple-system, BlinkMacSystemFont, "SF Pro Display", monospace';
      ctx.fillText(top, size / 2, size * 0.31);
      ctx.fillText(bottom, size / 2, size * 0.71);
    } else {
      ctx.font = '800 50px -apple-system, BlinkMacSystemFont, "SF Pro Display", monospace';
      ctx.fillText(otp, size / 2, size / 2 + 2);
    }

    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const buffer = await blob.arrayBuffer();
    return `data:image/png;base64,${arrayBufferToBase64(buffer)}`;
  } catch {
    return null;
  }
}

const SMART_COLORS = {
  calendar: '#188038',
  delivery: '#E37400',
  security: '#D93025',
  transaction: '#007B83',
  statement: '#3F51B5'
};

const PERSONAL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com'
]);

/**
 * Fetch and cache a sender domain's 128px favicon as a PNG data URL.
 * Returns null for personal email domains or on fetch failure.
 * @param {string} senderEmail
 * @returns {Promise<string | null>}
 */
export async function getSenderFaviconUrl(senderEmail = '') {
  try {
    const atIdx = senderEmail.lastIndexOf('@');
    if (atIdx === -1) return null;
    const domain = senderEmail.slice(atIdx + 1).trim().toLowerCase();
    if (!domain || PERSONAL_DOMAINS.has(domain)) return null;

    const { faviconCache = {} } = await chrome.storage.session.get('faviconCache');
    if (domain in faviconCache) {
      return faviconCache[domain];
    }

    const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 100) return null;
    const mime = res.headers.get('content-type') || 'image/png';
    const dataUrl = `data:${mime};base64,${arrayBufferToBase64(buffer)}`;

    faviconCache[domain] = dataUrl;
    const keys = Object.keys(faviconCache);
    if (keys.length > 50) {
      for (const oldKey of keys.slice(0, keys.length - 50)) {
        delete faviconCache[oldKey];
      }
    }
    await chrome.storage.session.set({ faviconCache });
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * Render a 64x64 smart category badge for notification thumbnails.
 * @param {'calendar' | 'delivery' | 'security' | 'transaction' | 'statement'} kind
 * @returns {Promise<string | null>}
 */
export async function createSmartBadgeUrl(kind) {
  try {
    if (typeof OffscreenCanvas === 'undefined') return null;
    const size = 64;
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.roundRect(2, 2, size - 4, size - 4, 14);
    ctx.fillStyle = SMART_COLORS[kind] || '#5F6368';
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (kind === 'calendar') {
      ctx.beginPath();
      ctx.roundRect(16, 19, 32, 28, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(16, 28);
      ctx.lineTo(48, 28);
      ctx.moveTo(24, 14);
      ctx.lineTo(24, 21);
      ctx.moveTo(40, 14);
      ctx.lineTo(40, 21);
      ctx.stroke();
    } else if (kind === 'delivery') {
      ctx.beginPath();
      ctx.roundRect(16, 17, 32, 30, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(16, 27);
      ctx.lineTo(48, 27);
      ctx.moveTo(32, 17);
      ctx.lineTo(32, 33);
      ctx.stroke();
    } else if (kind === 'security') {
      // Shield outline + alert line
      ctx.beginPath();
      ctx.moveTo(32, 14);
      ctx.lineTo(46, 20);
      ctx.lineTo(46, 33);
      ctx.quadraticCurveTo(46, 44, 32, 50);
      ctx.quadraticCurveTo(18, 44, 18, 33);
      ctx.lineTo(18, 20);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(32, 25);
      ctx.lineTo(32, 34);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(32, 40, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'transaction') {
      // Credit card outline + stripe
      ctx.beginPath();
      ctx.roundRect(14, 20, 36, 24, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(14, 28);
      ctx.lineTo(50, 28);
      ctx.moveTo(20, 37);
      ctx.lineTo(28, 37);
      ctx.stroke();
    } else if (kind === 'statement') {
      // Document outline + lines
      ctx.beginPath();
      ctx.roundRect(18, 14, 28, 36, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(25, 24);
      ctx.lineTo(39, 24);
      ctx.moveTo(25, 32);
      ctx.lineTo(39, 32);
      ctx.moveTo(25, 40);
      ctx.lineTo(34, 40);
      ctx.stroke();
    }

    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const buffer = await blob.arrayBuffer();
    return `data:image/png;base64,${arrayBufferToBase64(buffer)}`;
  } catch {
    return null;
  }
}

/**
 * Draw the monochrome outline envelope with an optional sleek corner badge
 * (and transparent cutout halo) onto an OffscreenCanvas and return ImageData.
 * @param {number} size
 * @param {string} badgeText
 * @param {string} badgeColor
 * @returns {ImageData | null}
 */
function renderToolbarIconSize(size, badgeText, badgeColor, badgeStyle = 'dot') {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const hw = size * 0.44;
  const hh = size * 0.34;
  const left = cx - hw;
  const right = cx + hw;
  const top = cy - hh;
  const r = size * 0.11;
  const stroke = Math.max(1.3, size * 0.105);

  ctx.strokeStyle = badgeText === 'OFF' ? 'rgba(128, 134, 139, 0.45)' : '#80868B';
  ctx.lineWidth = stroke;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Minimal rounded envelope outline
  ctx.beginPath();
  ctx.roundRect(left, top, hw * 2, hh * 2, r);
  ctx.stroke();

  // Clean single V-flap
  ctx.beginPath();
  ctx.moveTo(left + stroke * 0.4, top + stroke * 0.45);
  ctx.lineTo(cx, cy + hh * 0.18);
  ctx.lineTo(right - stroke * 0.4, top + stroke * 0.45);
  ctx.stroke();

  if (badgeText && badgeText !== 'OFF' && badgeStyle === 'count' && badgeText !== 'ZZZ') {
    // Compact pill in the bottom-right corner of the envelope
    const pillH = Math.round(size * 0.50);
    const fontSize = Math.round(size * 0.35);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif`;
    const textW = ctx.measureText(badgeText).width;
    const pillW = Math.max(pillH, Math.ceil(textW + size * 0.22));
    const px = size - pillW;
    const py = size - pillH;
    const pr = pillH / 2;
    const halo = Math.max(1, size * 0.06);

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.roundRect(px - halo, py - halo, pillW + halo * 2, pillH + halo * 2, pr + halo);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = badgeColor;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, pr);
    ctx.fill();

    if (size >= 24) {
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, px + pillW / 2, py + pillH / 2 + 0.5);
    }

    return ctx.getImageData(0, 0, size, size);
  }

  if (badgeText && badgeText !== 'OFF' && badgeStyle !== 'none') {
    // Minimalist notification dot in the top-right corner, clamped inside canvas bounds
    const dotR = size * 0.16;
    const dx = Math.min(right - dotR * 0.45, size - dotR - 0.5);
    const dy = Math.max(top + dotR * 0.35, dotR + 0.5);
    const halo = Math.max(1, size * 0.065);

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(dx, dy, dotR + halo, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = badgeColor === '#D93025' ? '#EA4335' : badgeColor;
    ctx.beginPath();
    ctx.arc(dx, dy, dotR, 0, Math.PI * 2);
    ctx.fill();
  }

  return ctx.getImageData(0, 0, size, size);
}

/**
 * Create 16px and 32px ImageData for chrome.action.setIcon().
 * @param {string} badgeText
 * @param {string} badgeColor
 * @param {'dot' | 'count' | 'none'} badgeStyle
 * @returns {{ 16: ImageData, 32: ImageData } | null}
 */
export function createToolbarIconSet(badgeText = '', badgeColor = '#D93025', badgeStyle = 'dot') {
  try {
    const img16 = renderToolbarIconSize(16, badgeText, badgeColor, badgeStyle);
    const img32 = renderToolbarIconSize(32, badgeText, badgeColor, badgeStyle);
    if (!img16 || !img32) return null;
    return { 16: img16, 32: img32 };
  } catch {
    return null;
  }
}
