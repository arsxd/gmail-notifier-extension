const steps = [...document.querySelectorAll('.steps button')];
const scene = document.querySelector('#scene');
let current = 0;
function show(index) {
  current = (index + steps.length) % steps.length;
  steps.forEach((button, i) => button.setAttribute('aria-pressed', String(i === current)));
  scene.querySelectorAll('.slide').forEach((slide, i) => slide.hidden = i !== current);
  scene.dataset.step = current + 1;
  scene.querySelector('figcaption span').textContent =
    (current + 1) + ' / ' + steps.length + ' · ' + steps[current].querySelector('strong').textContent;
}
steps.forEach((button, i) => button.addEventListener('click', () => {
  show(i);
  if (matchMedia('(max-width:680px)').matches) scene.scrollIntoView({ block: 'nearest' });
}));
scene.querySelectorAll('button').forEach((button, i) => button.addEventListener('click', () => show(current + (i ? 1 : -1))));
const links = [...document.querySelectorAll('aside a')];
const observe = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) {
    links.forEach(link => link.hash === '#' + entry.target.id
      ? link.setAttribute('aria-current','location') : link.removeAttribute('aria-current'));
  }
}, { rootMargin: '-16% 0px -72% 0px' });
document.querySelectorAll('main section').forEach(section => observe.observe(section));
function expandAnswer() {
  const target = document.getElementById(location.hash.slice(1));
  if (target?.tagName === 'DETAILS') target.open = true;
}
window.addEventListener('hashchange', expandAnswer);
expandAnswer();
