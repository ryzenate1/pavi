const useDesktopScroll = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
let scrollController;

async function syncScroll() {
  if (!useDesktopScroll.matches) {
    scrollController?.destroy();
    scrollController = undefined;
    return;
  }
  const { default: Lenis } = await import('lenis');
  if (!useDesktopScroll.matches || scrollController) return;

  scrollController = new Lenis({
    autoRaf: true,
    anchors: true,
    lerp: 0.14,
    stopInertiaOnNavigate: true,
    prevent: node => node instanceof Element && Boolean(node.closest('dialog')),
  });
}

useDesktopScroll.addEventListener('change', () => { void syncScroll().catch(() => {}); });
void syncScroll().catch(() => {});
