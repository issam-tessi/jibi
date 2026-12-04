// Tapping the tab you're already on scrolls its screen back to the top (the usual iOS behaviour).
const listeners = new Set<() => void>();

export function onScrollToTop(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function scrollToTop() {
  listeners.forEach((fn) => fn());
}
