import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import { usernameFromEmail } from '@/hooks/use-app-users';
import { biometricAvailable, enrollBiometric, forgetBiometric, verifyBiometric } from '@/lib/biometric';
import { formatMoney } from '@/lib/money';
import { useAuth } from '@/providers/auth-provider';

/** How long balances stay visible after Face ID; 0 = until you leave the app. */
export const RELOCK_CHOICES = [
  { minutes: 1, label: '1 min' },
  { minutes: 5, label: '5 min' },
  { minutes: 15, label: '15 min' },
  { minutes: 0, label: 'Until I leave' },
] as const;
const DEFAULT_RELOCK_MINUTES = 5;
/** Quick trips out of the app (a notification, the app switcher) don't hide the balances again. */
const AWAY_GRACE_MS = 30 * 1000;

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

  // Leaving the app hides the balances (so the app switcher doesn't show them). Only a real trip to the
  // background counts: iOS also goes "inactive" for the Face ID prompt, Control Center or a notification,
  // which used to hide them again right away. Coming back within the grace period shows them again.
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
        if (hiddenForAway.current && away < AWAY_GRACE_MS) setLocked(false);
        hiddenForAway.current = false;
      }
    });
    return () => sub.remove();
  }, [enabled]);

  // ...and after the chosen time since unlocking.
  useEffect(() => {
    if (!enabled || locked || !unlockedAt || !relockMinutes) return;
    const left = unlockedAt + relockMinutes * 60 * 1000 - Date.now();
    const timer = setTimeout(lock, Math.max(0, left));
    return () => clearTimeout(timer);
  }, [enabled, locked, unlockedAt, relockMinutes, lock]);

  const unlock = useCallback(async () => {
    if (!enabled) return true;
    const ok = await verifyBiometric(userId);
    if (ok) {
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
    <PrivacyContext value={{ enabled, locked, available, relockMinutes, setRelockMinutes, unlock, lock, enable, disable }}>{children}</PrivacyContext>
  );
}

export function usePrivacy() {
  const ctx = use(PrivacyContext);
  if (!ctx) throw new Error('usePrivacy must be used inside <PrivacyProvider>');
  return ctx;
}

/** Placeholder shown instead of an amount while locked. */
export const MASKED = '•••••';

/** Money formatter that respects the privacy lock: every amount becomes "••••• DT" while balances are hidden. */
export function useMoneyFormat(currency: string) {
  const { locked } = usePrivacy();
  return (minor: number) => (locked ? `${MASKED} DT` : formatMoney(minor, currency));
}
