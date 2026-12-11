import './portrait-gallery.js';
import './soft-scroll.js';
import { animate } from 'motion/mini';
import { inView, scroll } from 'motion';

const ease = [0.22, 1, 0.36, 1];
const motionRoot = document.getElementById('case-root');
const work = document.getElementById('work');
if (motionRoot && work) {
  let cases;
  const loadCases = () => cases ??= import('./case-dialog.jsx');
  inView(work, () => { loadCases().catch(() => { cases = undefined; }); }, { margin: '320px' });
  work.addEventListener('click', event => {
    const link = event.target.closest('a[data-case]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    loadCases().then(({ openCase }) => openCase(motionRoot, link)).catch(() => window.location.assign(link.href));
  });
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const portrait = document.querySelector('[data-portrait]');
  const photo = portrait?.querySelector('img');
  const insets = document.querySelectorAll('[data-portrait-accent]');
  const hero = document.querySelector('.garden-hero');
  if (portrait && photo && hero) {
    animate(portrait.querySelector('.portrait-mask'), { clipPath: ['inset(9% 8% 12% 8% round 48% 48% 5% 5% / 35% 35% 5% 5%)', 'inset(0% 0% 0% 0% round 48% 48% 5% 5% / 35% 35% 5% 5%)'] }, { duration: 1.05, ease });
    if (matchMedia('(min-width: 701px)').matches) {
      scroll(animate(photo, { transform: ['translateY(0px) scale(1.08)', 'translateY(26px) scale(1.12)'] }, { ease: 'linear' }), { target: hero, offset: ['start start', 'end start'] });
    }
  }
  for (const inset of insets) {
    animate(inset, { opacity: [0.5, 1], translate: ['0px 17px', '0px 0px'] }, { duration: 0.83, delay: 0.2, ease });
  }
}

const navLinks = [...document.querySelectorAll('.garden-nav nav a[href^="#"]')];
if (navLinks.length && 'IntersectionObserver' in window) {
  const sections = new Map(navLinks.map(link => [document.getElementById(link.hash.slice(1)), link]));
  const hero = document.querySelector('.garden-hero');
  function markCurrent(section) {
    for (const link of navLinks) {
      if (sections.get(section) === link) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  const observer = new IntersectionObserver(entries => {
    const section = entries.find(entry => entry.isIntersecting)?.target;
    if (section) markCurrent(section);
  }, { rootMargin: '-25% 0px -55% 0px' });
  for (const section of sections.keys()) if (section) observer.observe(section);
  if (hero) observer.observe(hero);
  const footer = document.querySelector('.garden-footer');
  if (footer) {
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) markCurrent(footer.closest('section'));
    }).observe(footer);
  }
}

const kitten = document.querySelector('.footer-cat');
if (kitten) {
  kitten.hidden = false;
  const greeting = document.getElementById('cat-greeting');
  let greetingMotion;
  kitten.addEventListener('click', () => {
    greeting.textContent = 'The kitten says hello.';
    const heart = kitten.querySelector('.footer-cat-heart');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      kitten.classList.add('has-greeted');
      return;
    }
    greetingMotion?.stop();
    greetingMotion = animate(heart, {
      opacity: [0, 1, 0],
      transform: ['translateY(2px) scale(.65)', 'translateY(-12px) scale(1)', 'translateY(-27px) scale(.74)'],
    }, { duration: 0.8, ease });
  });
}
