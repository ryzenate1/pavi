import { animate } from 'motion/mini';

const dialog = document.querySelector('.portrait-dialog');
const portraits = [...document.querySelectorAll('[data-portrait-photo]')];

if (dialog && portraits.length) {
  const picture = dialog.querySelector('.photo-view img');
  const caption = dialog.querySelector('figcaption');
  const count = dialog.querySelector('.photo-count');
  const close = dialog.querySelector('.photo-close');
  const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
  let opener;
  let index = 0;
  let swipe;
  let frameMotion;

  function showPhoto(next, direction = 0) {
    index = (next + portraits.length) % portraits.length;
    const link = portraits[index];
    const source = link.querySelector('img');
    picture.src = link.href;
    picture.alt = source.alt;
    caption.textContent = link.dataset.portraitPhoto;
    count.textContent = (index + 1) + ' of ' + portraits.length;

    if (!prefersStill.matches) {
      frameMotion?.cancel();
      frameMotion = animate(picture, {
        opacity: [0.68, 1],
        transform: ['translateX(' + direction * 12 + 'px) scale(.99)', 'translateX(0px) scale(1)'],
      }, { duration: 0.29, ease: [0.22, 1, 0.36, 1] });
    }
  }

  portraits.forEach((link, position) => {
    link.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      dialog.showModal();
      showPhoto(position);
      close.focus();
    });
  });
  close.addEventListener('click', () => dialog.close());
  dialog.querySelector('.photo-prev').addEventListener('click', () => showPhoto(index - 1, -1));
  dialog.querySelector('.photo-next').addEventListener('click', () => showPhoto(index + 1, 1));
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    frameMotion?.cancel();
    picture.removeAttribute('src');
    opener?.focus({ preventScroll: true });
  });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' ? -1 : 1;
    showPhoto(index + direction, direction);
  });
  const stage = dialog.querySelector('.photo-view');
  stage.addEventListener('pointerdown', event => { if (event.pointerType === 'touch') swipe = event.clientX; });
  stage.addEventListener('pointerup', event => {
    const distance = swipe === undefined ? 0 : swipe - event.clientX;
    swipe = undefined;
    if (Math.abs(distance) < 44) return;
    const direction = Math.sign(distance);
    showPhoto(index + direction, direction);
  });
  stage.addEventListener('pointercancel', () => { swipe = undefined; });
}
