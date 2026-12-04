import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, View } from 'react-native';

import { usernameFromEmail } from '@/hooks/use-app-users';
import { biometricAvailable, enrollBiometric, forgetBiometric, verifyBiometric } from '@/lib/biometric';
import { formatMoney } from '@/lib/money';
import { useAuth } from '@/providers/auth-provider';

/**
 * How long balances stay visible once you stop using the app (any tap or scroll keeps them showing).
 * 0 = they never hide on their own; only being away from the app for a while hides them.
 */
export const RELOCK_CHOICES = [
  { minutes: 5, label: '5 min' },
  { minutes: 15, label: '15 min' },
  { minutes: 60, label: '1 hour' },
  { minutes: 0, label: 'Never' },
] as const;
const DEFAULT_RELOCK_MINUTES = 15;
/** With "Never": how long you can be away from the app before they hide. */
const NEVER_AWAY_MS = 15 * 60 * 1000;
const CHECK_EVERY_MS = 10 * 1000;

type Privacy = {
  /** Face ID lock is turned on for this user on this device. */
  enabled: boolean;
  /** Balances are currently hidden. */
  locked: boolean;
  /** This device can do Face ID / Touch ID / Windows Hello. */
  available: boolean;
  /** Minutes balances stay visible after unlocking (0 = until leaving the app). */
  relockMinutes: number;
  setRelockMinutes: (minutes: number) => void;
  unlock: () => Promise<boolean>;
  lock: () => void;
  enable: () => Promise<boolean>;
  disable: () => Promise<boolean>;
};

const PrivacyContext = createContext<Privacy | null>(null);

/**
 * Privacy screen for balances: hides amounts until the device owner passes Face ID.
 * It's a shoulder-surfing guard, not encryption — data access is still governed by sign-in and RLS.
 */
export function PrivacyProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const name = usernameFromEmail(session?.user.email);
  const settingKey = `jibi.lock.enabled.${userId}`;
  const relockKey = `jibi.lock.minutes.${userId}`;

  const [enabled, setEnabled] = useState(false);
  // Start hidden until the saved setting is read, so balances never flash on screen before the lock applies.
  const [locked, setLocked] = useState(true);
  const [available, setAvailable] = useState(false);
  const [unlockedAt, setUnlockedAt] = useState(0);
  const [relockMinutes, setRelock] = useState(DEFAULT_RELOCK_MINUTES);
  const awaySince = useRef<number | null>(null);
  const hiddenForAway = useRef(false);
  const lockedRef = useRef(locked);
  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);
  /** Last time the app was touched (or unlocked); the timer counts from here, not from unlocking. */
  const lastActive = useRef(Date.now());
  const windowMs = relockMinutes ? relockMinutes * 60 * 1000 : NEVER_AWAY_MS;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      AsyncStorage.getItem(settingKey).catch(() => null),
      biometricAvailable(),
      AsyncStorage.getItem(relockKey).catch(() => null),
    ]).then(([on, can, minutes]) => {
      if (cancelled) return;
      if (minutes !== null && RELOCK_CHOICES.some((c) => String(c.minutes) === minutes)) setRelock(Number(minutes));
      setAvailable(can);
      setEnabled(on === '1');
      setLocked(on === '1');
    });
    return () => {
      cancelled = true;
    };
  }, [settingKey, relockKey]);

  const lock = useCallback(() => {
    if (enabled) setLocked(true);
  }, [enabled]);

  const setRelockMinutes = useCallback(
    (minutes: number) => {
      setRelock(minutes);
      AsyncStorage.setItem(relockKey, String(minutes)).catch(() => {});
    },
    [relockKey]
  );

  // Leaving the app masks the balances at once (so the app switcher preview stays private), but coming back
  // shows them again unless you've been gone longer than the chosen time. Only a real trip to the background
  // counts: the Face ID prompt, Control Center and notifications only make iOS "inactive".
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (!enabled) return;
      if (state === 'background') {
        awaySince.current = Date.now();
        hiddenForAway.current = !lockedRef.current;
        setLocked(true);
      } else if (state === 'active' && awaySince.current !== null) {
        const away = Date.now() - awaySince.current;
        awaySince.current = null;
        if (hiddenForAway.current && away < windowMs) {
          lastActive.current = Date.now();
          setLocked(false);
        }
        hiddenForAway.current = false;
      }
    });
    return () => sub.remove();
  }, [enabled, windowMs]);

  // While shown: hide once the app hasn't been touched for the chosen time ("Never" doesn't).
  useEffect(() => {
    if (!enabled || locked || !relockMinutes) return;
    const id = setInterval(() => {
      if (Date.now() - lastActive.current >= windowMs) setLocked(true);
    }, CHECK_EVERY_MS);
    return () => clearInterval(id);
  }, [enabled, locked, relockMinutes, windowMs, unlockedAt]);

  const unlock = useCallback(async () => {
    if (!enabled) return true;
    const ok = await verifyBiometric(userId);
    if (ok) {
      lastActive.current = Date.now();
      setLocked(false);
      setUnlockedAt(Date.now());
    }
    return ok;
  }, [enabled, userId]);

  const enable = useCallback(async () => {
    const ok = await enrollBiometric(userId, name);
    if (!ok) return false;
    await AsyncStorage.setItem(settingKey, '1').catch(() => {});
    setEnabled(true);
    setLocked(false);
    setUnlockedAt(Date.now());
    return true;
  }, [userId, name, settingKey]);

  // Turning the lock off requires passing Face ID, so whoever holds the phone can't just disable it.
  const disable = useCallback(async () => {
    if (!(await verifyBiometric(userId))) return false;
    await AsyncStorage.removeItem(settingKey).catch(() => {});
    await forgetBiometric(userId);
    setEnabled(false);
    setLocked(false);
    return true;
  }, [userId, settingKey]);

  return (
    <PrivacyContext value={{ enabled, locked, available, relockMinutes, setRelockMinutes, unlock, lock, enable, disable }}>
      {/* Any touch counts as using the app (it only reads, never claims the touch). */}
      <View style={{ flex: 1 }} onTouchStart={() => (lastActive.current = Date.now())}>
        {children}
      </View>
    </PrivacyContext>
  );
}

export function usePrivacy() {
  const ctx = use(PrivacyContext);
  if (!ctx) throw new Error('usePrivacy must be used inside <PrivacyProvider>');
  return ctx;
}

/** Placeholder shown instead of an amount while locked. */
export const MASKED = '•••••';

/**
 * Money formatter that respects the privacy lock: amounts become "••••• DT" while balances are hidden.
 * Pass `{ spending: true }` for individual payments and day totals (what you spent today, yesterday…):
 * those stay readable; only balances and everything derived from them (plans, insights) are hidden.
 */
export function useMoneyFormat(currency: string, opts?: { spending?: boolean }) {
  const { locked } = usePrivacy();
  const hide = locked && !opts?.spending;
  return (minor: number) => (hide ? `${MASKED} DT` : formatMoney(minor, currency));
}
