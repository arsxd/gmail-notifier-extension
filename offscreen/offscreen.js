/**
 * Handles offscreen Web API tasks (audio chime playback and clipboard copy)
 * requested by the service worker.
 */

let audioCtx = null;
let idleCloseTimer = null;

function scheduleIdleClose() {
  clearTimeout(idleCloseTimer);
  idleCloseTimer = setTimeout(() => {
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
    window.close();
  }, 5000);
}

const CHIME_PROFILES = [
  // Account 0: Bright C6 -> E6
  [
    { freq: 1046.5, start: 0, duration: 0.14 },
    { freq: 1318.51, start: 0.11, duration: 0.24 }
  ],
  // Account 1: Warm G5 -> B5 -> D6
  [
    { freq: 783.99, start: 0, duration: 0.11 },
    { freq: 987.77, start: 0.09, duration: 0.11 },
    { freq: 1174.66, start: 0.18, duration: 0.22 }
  ],
  // Account 2+: Crisp A5 -> E6
  [
    { freq: 880.0, start: 0, duration: 0.13 },
    { freq: 1318.51, start: 0.1, duration: 0.24 }
  ]
];

function playNotes(notes) {
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new AudioContext();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }

  const now = audioCtx.currentTime;
  for (const note of notes) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = note.type || 'sine';
    osc.frequency.setValueAtTime(note.freq, now + note.start);

    const peak = note.gain ?? 0.18;
    gain.gain.setValueAtTime(0.0001, now + note.start);
    gain.gain.exponentialRampToValueAtTime(peak, now + note.start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.02);
  }
}

const GMAIL_CHIME_NOTES = [
  // Bright Gmail-style two-tone bell (E5 -> B5) with gentle harmonic shimmer
  { freq: 659.25, start: 0, duration: 0.16, gain: 0.16, type: 'sine' },
  { freq: 1318.51, start: 0, duration: 0.12, gain: 0.04, type: 'triangle' },
  { freq: 987.77, start: 0.1, duration: 0.32, gain: 0.19, type: 'sine' },
  { freq: 1975.53, start: 0.1, duration: 0.22, gain: 0.045, type: 'triangle' }
];

function playChime(accountIndex = 0, soundMode = 'chime') {
  if (soundMode === 'gmail') {
    playNotes(GMAIL_CHIME_NOTES);
    return;
  }
  const profile = CHIME_PROFILES[Math.min(accountIndex, CHIME_PROFILES.length - 1)] || CHIME_PROFILES[0];
  playNotes(profile);
}

function copyText(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    if (!document.execCommand('copy')) throw new Error('execCommand copy returned false');
  } finally {
    textarea.remove();
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'PLAY_CHIME') {
    try {
      playChime(Number(message.accountIndex) || 0, message.soundMode || 'chime');
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    } finally {
      scheduleIdleClose();
    }
    return false;
  }

  if (message?.type === 'CLEAR_MATCHING_CODE') {
    // Compare in the offscreen document. Never forward clipboard contents.
    let matches = false;
    const check = event => {
      event.preventDefault();
      const data = event.clipboardData;
      matches = data?.types.length === 1 && data.getData('text/plain') === message.text;
    };
    const target = document.createElement('textarea');
    document.body.appendChild(target);
    document.addEventListener('paste', check, {once:true});
    try {
      target.focus();
      document.execCommand('paste');
      if (matches) {
        const clear = event => {
          event.preventDefault();
          event.clipboardData.setData('text/plain', '');
        };
        document.addEventListener('copy', clear, {once:true});
        try { matches = document.execCommand('copy'); }
        finally { document.removeEventListener('copy', clear); }
      }
      sendResponse({ok:matches});
    } catch {
      sendResponse({ok:false});
    } finally {
      document.removeEventListener('paste',check);
      target.remove();
      scheduleIdleClose();
    }
    return false;
  }

  if (message?.type === 'COPY_TEXT') {
    try {
      copyText(String(message.text || ''));
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    } finally {
      scheduleIdleClose();
    }
    return false;
  }

  return false;
});
