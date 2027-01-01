import { useEffect, useRef, useState, type RefObject } from 'react';
import { ActivityIndicator, StyleSheet, View, type ScrollView } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** In points the content moves (the finger moves twice as far): refresh, or load the whole app again. */
const TRIGGER = 60;
const DEEP = 135;
const MAX = 175;
/** Where the content rests while refreshing. */
const HOLD = 52;
/** Keeps the spinner from flashing when the refresh is instant. */
const MIN_SPIN_MS = 450;
const EASE = 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)';

type Stage = 'idle' | 'pull' | 'refresh' | 'reload' | 'busy';

/**
 * Pull-to-refresh for the web, where RefreshControl does nothing. It writes straight to the page's elements:
 * the finger moves them once per frame and letting go is a CSS transition, so nothing re-renders on the way.
 * While pulling, the browser's own scrolling (and the iOS bounce) is held off so only one thing moves the content.
 */
export function WebPull({
  scroll,
  content,
  top,
  onRefresh,
  onReload,
}: {
  scroll: RefObject<ScrollView | null>;
  content: RefObject<View | null>;
  /** Where the content starts, below a pinned header. */
  top: number;
  onRefresh: () => Promise<unknown>;
  onReload: () => void;
}) {
  const theme = useTheme();
  const pill = useRef<View>(null);
  const [stage, setStage] = useState<Stage>('idle');
  const actions = useRef({ onRefresh, onReload });
  useEffect(() => {
    actions.current = { onRefresh, onReload };
  });

  useEffect(() => {
    const scroller = scroll.current?.getScrollableNode() as HTMLElement | undefined;
    const page = content.current as unknown as HTMLElement | null;
    const badge = pill.current as unknown as HTMLElement | null;
    if (!scroller || !page || !badge) return;
    scroller.style.setProperty('overscroll-behavior-y', 'none');

    let start: { x: number; y: number } | null = null;
    let pulling = false;
    let busy = false;
    let offset = 0;
    let frame = 0;
    let shown: Stage = 'idle';
    let cleanUp: ReturnType<typeof setTimeout> | undefined;
    let gone = false;

    const show = (next: Stage) => {
      if (next !== shown && !gone) setStage((shown = next));
    };
    const paint = () => {
      frame = 0;
      page.style.transform = `translate3d(0, ${offset}px, 0)`;
      badge.style.transform = `translate3d(0, ${offset - 44}px, 0)`;
      badge.style.opacity = String(Math.min(1, offset / 28));
    };
    const moveTo = (to: number) => {
      cancelAnimationFrame(frame);
      offset = to;
      page.style.transition = EASE;
      badge.style.transition = `${EASE}, opacity 200ms`;
      paint();
      clearTimeout(cleanUp);
      if (to === 0)
        cleanUp = setTimeout(() => {
          // At rest the page is a plain element again, with no layer of its own.
          for (const el of [page, badge]) el.style.transition = el.style.willChange = '';
          page.style.transform = '';
          show('idle');
        }, 340);
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && !busy && scroller.scrollTop <= 0 ? { x: t.clientX, y: t.clientY } : null;
      pulling = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!pulling) {
        if (!dx && !dy) return;
        // Decided on the first movement, before the browser starts scrolling: only a downward drag is a pull.
        if (dy <= Math.abs(dx) || scroller.scrollTop > 0 || !e.cancelable || e.touches.length > 1) {
          start = null;
          return;
        }
        pulling = true;
        clearTimeout(cleanUp);
        for (const el of [page, badge]) {
          el.style.transition = 'none';
          el.style.willChange = 'transform';
        }
      }
      if (e.cancelable) e.preventDefault();
      // Resistance: half the finger's travel, easing off towards the end.
      const raw = Math.max(0, dy * 0.5);
      offset = raw < DEEP ? raw : Math.min(MAX, DEEP + (raw - DEEP) * 0.4);
      if (!frame) frame = requestAnimationFrame(paint);
      show(offset >= DEEP ? 'reload' : offset >= TRIGGER ? 'refresh' : 'pull');
    };
    const onEnd = async (e: TouchEvent) => {
      if (!pulling) return;
      pulling = false;
      start = null;
      if (e.type === 'touchcancel' || offset < TRIGGER) return moveTo(0);
      const reload = offset >= DEEP;
      busy = true;
      show('busy');
      moveTo(HOLD);
      const spun = new Promise((r) => setTimeout(r, MIN_SPIN_MS));
      try {
        if (reload) {
          await spun;
          actions.current.onReload();
          return;
        }
        await Promise.all([actions.current.onRefresh(), spun]);
      } catch {
        // The screens show their own errors; the page still goes back in place.
      }
      busy = false;
      if (!gone) moveTo(0);
    };

    scroller.addEventListener('touchstart', onStart, { passive: true });
    scroller.addEventListener('touchmove', onMove, { passive: false });
    scroller.addEventListener('touchend', onEnd);
    scroller.addEventListener('touchcancel', onEnd);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      clearTimeout(cleanUp);
      page.style.transform = page.style.transition = page.style.willChange = '';
      scroller.removeEventListener('touchstart', onStart);
      scroller.removeEventListener('touchmove', onMove);
      scroller.removeEventListener('touchend', onEnd);
      scroller.removeEventListener('touchcancel', onEnd);
    };
  }, [scroll, content]);

  const deep = stage === 'reload';
  return (
    <View pointerEvents="none" aria-hidden style={[styles.wrap, { top }]}>
      <View ref={pill} style={styles.hidden}>
        <View style={[styles.pill, { backgroundColor: deep ? theme.accent : theme.card, borderColor: theme.border }]}>
          {stage === 'busy' ? (
            <ActivityIndicator size="small" color={theme.textSecondary} />
          ) : (
            <ThemedText type="smallBold" style={{ color: deep ? theme.onAccent : stage === 'refresh' ? theme.text : theme.textSecondary }}>
              {deep ? '↻ Let go to restart the app' : stage === 'refresh' ? '↻ Let go to refresh' : '↓ Pull to refresh'}
            </ThemedText>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, zIndex: 10, alignItems: 'center' },
  hidden: { opacity: 0 },
  pill: { minWidth: 40, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.three, alignItems: 'center', justifyContent: 'center' },
});
