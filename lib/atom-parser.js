/**
 * Lightweight, DOM-free XML parser for Gmail Atom feeds.
 * Safe to run inside MV3 service workers where DOMParser is unavailable.
 */

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

/**
 * Decode common XML/HTML entities.
 * @param {string} text
 * @returns {string}
 */
export function decodeEntities(text) {
  if (!text) return '';
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, code) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const cp = Number.parseInt(code.slice(2), 16);
      return !Number.isNaN(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
    }
    if (code.startsWith('#')) {
      const cp = Number.parseInt(code.slice(1), 10);
      return !Number.isNaN(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
    }
    return ENTITY_MAP[code] ?? match;
  });
}

/**
 * Extract the text content of the first matching tag within an XML block.
 * @param {string} xml
 * @param {string} tagName
 * @returns {string}
 */
function getTagText(xml, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = xml.match(re);
  if (!match) return '';
  return decodeEntities(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim());
}

/**
 * Extract href attribute from <link ... /> inside an XML block.
 * @param {string} xml
 * @returns {string}
 */
function getLinkHref(xml) {
  const match = xml.match(/<link[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i);
  return match ? decodeEntities(match[1]) : '';
}

/**
 * Parse a Gmail Atom feed XML string.
 * @param {string} xml
 * @param {number} accountIndex
 * @returns {{ feedTitle: string, unreadCount: number, entries: Array<{ id: string, title: string, summary: string, issued: string, link: string, authorName: string, authorEmail: string }> }}
 */
export function parseGmailAtom(xml, accountIndex) {
  const firstEntryIdx = xml.search(/<entry[\s>]/i);
  const headerXml = firstEntryIdx === -1 ? xml : xml.slice(0, firstEntryIdx);

  const feedTitle = getTagText(headerXml, 'title') || `Gmail /u/${accountIndex}`;
  const fullCountRaw = getTagText(headerXml, 'fullcount');
  const parsedCount = Number.parseInt(fullCountRaw, 10);

  const entries = [];
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(xml)) !== null) {
    const block = match[1];
    const authorBlockMatch = block.match(/<author\b[^>]*>([\s\S]*?)<\/author>/i);
    const authorBlock = authorBlockMatch ? authorBlockMatch[1] : '';

    const id = getTagText(block, 'id');
    const title = getTagText(block, 'title') || '(No subject)';
    const summary = getTagText(block, 'summary');
    const issued = getTagText(block, 'issued') || getTagText(block, 'modified');
    const link = getLinkHref(block) || `https://mail.google.com/mail/u/${accountIndex}/#inbox`;
    const authorName = getTagText(authorBlock, 'name');
    const authorEmail = getTagText(authorBlock, 'email');

    if (id) {
      entries.push({
        id,
        title,
        summary,
        issued,
        link,
        authorName: authorName || authorEmail || 'Gmail',
        authorEmail
      });
    }
  }

  return {
    feedTitle,
    unreadCount: Number.isNaN(parsedCount) ? entries.length : parsedCount,
    entries
  };
}
