// Session-only metadata for codes found beyond the Gmail snippet.
// Match message IDs, never just a thread (a thread can contain multiple codes).
export async function rememberCode(mailbox, ids, match, deadline) {
  const now = Date.now();
  if (!mailbox || !match?.code || !(deadline > now)) return;
  const {resolvedCodes = []} = await chrome.storage.session.get('resolvedCodes');
  const record = {mailbox:mailbox.toLowerCase(), ids:ids.filter(Boolean),
    code:match.code, autoCopy:match.autoCopy, deadline};
  if (!record.ids.length) return;
  const keep = resolvedCodes.filter(r => r.deadline > now &&
    (r.mailbox !== record.mailbox || !r.ids.some(id => record.ids.includes(id))));
  await chrome.storage.session.set({resolvedCodes:[record,...keep.slice(0,39)]});
}

// Apply only to the transient view returned by storage.get, never to local storage.
export function applyResolvedCodes(states, records = [], now = Date.now()) {
  for (const state of Object.values(states)) {
    const mailbox = state?.accountLabel?.toLowerCase();
    for (const email of state?.recentEmails || []) {
      const record = records.find(r => r.deadline > now && r.mailbox === mailbox && r.ids.includes(email.id));
      if (record) email.resolvedCode = record;
    }
  }
}
