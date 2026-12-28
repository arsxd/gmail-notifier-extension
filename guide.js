const one = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const steps = all('.steps button');
const articles = all('.directions article');
const slides = all('.slide');
const actions = all('.try');
const forward = one('#forward');
const back = one('#back');
const cue = one('#cue');
const announce = one('#announcement');
const progress = one('#progress');
const hints = [
  'Practice here. Nothing gets installed.',
  'Try the pin in this example.',
  'Try Refresh here. No sign-in needed.',
  'Try the example. No email is sent.',
  'Example complete'
];
const labels = ['Next step', 'Next step', 'Next step', 'Finish practice', 'Explore tips'];
let current = 0;
let phase = 0;

function show(index, speak = true) {
  current = Math.max(0, Math.min(steps.length, index));
  phase = 0;
  const done = current === steps.length;
  steps.forEach((step, i) => step.setAttribute('aria-pressed', String(i === current)));
  articles.forEach((article, i) => article.hidden = i !== current);
  slides.forEach((slide, i) => slide.hidden = i !== current);
  one('#scene').dataset.step = current + 1;
  one('.bubble').hidden = true;
  one('#pinned').hidden = current < 2;
  one('#restart').hidden = !done;
  back.hidden = !current;
  progress.textContent = done ? 'Practice complete' : 'Step ' + (current + 1) + ' of 4';
  one('#forward span').textContent = labels[current];
  cue.textContent = hints[current];
  actions[0].textContent = 'Add to Chrome';
  actions[1].setAttribute('aria-pressed', 'false');
  actions[2].textContent = 'Refresh';
  actions[3].textContent = 'Send test notification';
  if (speak) {
    announce.textContent = progress.textContent + '. ' + articles[current].textContent.trim();
    const bar = one('.steps');
    if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({block:'start'});
  }
}

function practice() {
  const control = actions[current];
  if (current === 0) {
    phase = (phase + 1) % 3;
    control.textContent = ['Add to Chrome', 'Add extension', 'Added ✓'][phase];
    cue.textContent = [hints[0], 'Now try “Add extension” to confirm.', 'Practice complete. Click Next step.'][phase];
  } else if (current === 1) {
    one('#pinned').hidden = !one('#pinned').hidden;
    const pinned = !one('#pinned').hidden;
    control.setAttribute('aria-pressed', String(pinned));
    cue.textContent = pinned ? 'See the blue envelope in the toolbar?' : hints[1];
  } else if (current === 2) {
    control.textContent = 'Refreshed ✓';
    cue.textContent = 'Practice complete. Try it in your own inbox.';
  } else if (current === 3) {
    one('.bubble').hidden = !one('.bubble').hidden;
    const visible = !one('.bubble').hidden;
    control.textContent = visible ? 'Sent ✓' : 'Send test notification';
    cue.textContent = visible ? 'Example only. Now try it in Chrome.' : hints[3];
  }
  announce.textContent = cue.textContent;
}

steps.forEach((step, i) => step.addEventListener('click', () => show(i)));
actions.forEach(button => button.addEventListener('click', practice));
back.addEventListener('click', () => {
  show(current - 1);
  if (back.hidden) forward.focus();
});
forward.addEventListener('click', () => {
  if (current === steps.length) {
    location.hash = 'tips';
    one('#tips summary').focus();
  } else show(current + 1);
});
one('#restart').addEventListener('click', () => { show(0); steps[0].focus(); });
one('#copy').addEventListener('click', () => {
  const example = one('#copy');
  const retry = example.textContent.includes('✓');
  example.setAttribute('data-copied', String(!retry));
  example.textContent = retry ? '084 215' : 'Copied ✓';
  one('#copy-info').textContent = retry ? 'Try clicking the digits. Your clipboard stays unchanged.' :
    'That’s how it works. Only the real extension copies a code.';
});
function openTopic() {
  const target = document.getElementById(location.hash.slice(1));
  if (!target) return;
  // Some settings sit inside a second disclosure, such as Delivery → Backup interval.
  const topic = target.tagName === 'DETAILS' ? target : target.closest('details');
  if (!topic) return;
  for (let panel = topic; panel; panel = panel.parentElement?.closest('details')) {
    panel.open = true;
  }
  target.scrollIntoView({block:'start'});
}
window.addEventListener('hashchange', openTopic);
all('a[href^="#"]').forEach(link => link.addEventListener('click', () => {
  if (link.hash === location.hash) openTopic();
}));
one('.sample').hidden = false;
show(0, false);
document.documentElement.classList.add('interactive');
openTopic();

function setupFilm() {
  const video = one('#watch video');
  const button = one('#play-film');
  video.controls = false;
  button.hidden = false;
  button.addEventListener('click', async () => {
    video.controls = true;
    button.hidden = true;
    video.focus({preventScroll:true});
    try {
      await video.play();
    } catch {
      if (video.error) {
        one('#watch figcaption').textContent = 'Video unavailable. Try the notification examples below.';
      }
    }
  });
}
if (all('#watch video').length) setupFilm();

// Index named destinations so search and the popup's help icons use the same links.
function setupFinder() {
  const input = one('#query');
  const matches = one('#matches');
  const entries = all('.shelf :is(details,dt,li,p)[id]').map(node => {
    const label = node.id === 'banner-codes' ? 'Show OTP codes in banners' :
      (node.querySelector('summary, strong') || node).textContent.trim();
    const description = node.tagName === 'DT' ? node.nextElementSibling.textContent : node.textContent;
    return {label, id:node.id, text:description.toLowerCase()};
  });
  one('.finder').hidden = false;
  input.addEventListener('input', () => {
    const words = input.value.toLowerCase().trim().split(/[\s-]+/).filter(Boolean);
    const hits = words.length ? entries.filter(item => words.every(word =>
      (item.text + ' ' + item.id).includes(word))) : [];
    hits.sort((a,b) => Number(words.every(w => b.label.toLowerCase().includes(w))) -
      Number(words.every(w => a.label.toLowerCase().includes(w))));
    one('#count').textContent = !words.length ? '' : hits.length ?
      hits.length + (hits.length === 1 ? ' topic' : ' topics') : 'No matches. Try “codes”, “sound” or “accounts”.';
    matches.replaceChildren(...hits.map(item => {
      const link = document.createElement('a');
      link.href = '#' + item.id;
      link.textContent = item.label;
      link.addEventListener('click', () => { if (location.hash === link.hash) openTopic(); });
      return link;
    }));
  });
}
if (all('#query').length) setupFinder();

// Fictional fixtures mirror buildEmailNotificationOptions in background.js.
function setupDemo() {
  const cases = {
    auto: ['NO', '083416 · Northwind', 'Your sign-in code · Copied ✓', 'In Chrome, paste with ⌘ V or Ctrl V. This example leaves your clipboard alone.'],
    otp: ['NO', '083416 · Northwind', 'Your sign-in code', 'Copy the code or type 083416. This demo leaves your clipboard alone.'],
    mail: ['MC', 'Maya Chen', 'Friday design review\nCan we move the review to tomorrow?', 'Try a button to see what it does. This example won’t change your mail.'],
    hidden: ['NO', 'Verification Code · Northwind', 'A verification code is available', 'Hide the digits when sharing your screen. You can still use Copy Code.'],
    sender: ['NO', 'Northwind', 'New message', 'Sender only hides the subject and removes the code button.'],
    test: ['GN', 'Heads Up for Gmail test', 'Desktop alerts are working!', 'The real test checks desktop alerts. It does not test incoming mail or push.']
  };
  const feedback = {
    'Copy 083416': 'The real button copies 083416. Paste it into the site that requested it.',
    'Copy Code': 'The real button copies the code without showing it in the banner.',
    Open: 'The real button opens the message in Gmail.',
    'Mute Sender': 'Future alerts from this sender are muted until you unmute them in Notifications.',
    'Mute Alerts 1h': 'This pauses alerts for all selected accounts for one hour.',
    'Mark as Read': 'This marks the message as read in the connected mailbox.',
    Archive: 'This removes the message from the inbox. It stays in Gmail’s All Mail.'
  };
  const picker = one('#example');
  const result = one('#result');
  const buttons = all('.banner-buttons button');
  function render() {
    const [selected, connected] = picker.value.split('-');
    const [initials, title, body, tip] = cases[selected];
    one('.portrait').textContent = initials;
    one('.banner-body b').textContent = title;
    one('.banner-body p').textContent = body;
    const code = selected === 'otp' || selected === 'hidden' || selected === 'auto';
    const labels = code ? [connected ? 'Mark as Read' : 'Open'] :
      connected ? ['Mark as Read','Archive'] : ['Mute Sender','Mute Alerts 1h'];
    if (code && selected !== 'auto') labels.unshift(selected === 'otp' ? 'Copy 083416' : 'Copy Code');
    one('.banner-buttons').hidden = selected === 'test';
    buttons.forEach((button,i) => {
      button.hidden = !labels[i];
      button.textContent = labels[i] || '';
    });
    result.textContent = connected ? 'These buttons need permission to change mail. This example leaves your inbox alone.' : tip;
  }
  one('#try-auto')?.addEventListener('click', () => {
    picker.value = 'auto';
    render();
  });
  picker.addEventListener('change', render);
  buttons.forEach(button => button.addEventListener('click', () => {
    result.textContent = feedback[button.textContent];
  }));
  render();
}
if (all('#example').length) setupDemo();
