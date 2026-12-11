(() => {
  if (location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    if (sessionStorage.getItem('welcomed') && !location.search.includes('welcome=1')) return;
    sessionStorage.setItem('welcomed', 'yes');
  } catch { /* Storage is optional. */ }
  const root = document.documentElement;
  const controller = new AbortController();
  const close = () => {
    root.classList.remove('greeting');
    controller.abort();
  };
  root.classList.add('greeting');
  for (const event of ['keydown', 'click', 'wheel', 'touchmove', 'pagehide']) {
    window.addEventListener(event, close, { passive: true, signal: controller.signal });
  }
  window.addEventListener('animationend', event => {
    if (event.target.matches?.('.welcome')) close();
  }, { signal: controller.signal });
  setTimeout(close, 3000);
})();
