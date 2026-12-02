import AsyncStorage from '@react-native-async-storage/async-storage';
import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytes } from 'expo-crypto';
import { createContext, use, useCallback, useEffect, useState, type PropsWithChildren } from 'react';

import { first, setCurrentUser, write } from '@/lib/db/client';
import { SEED_PROFILE } from '@/lib/db/schema';

// Local profiles: the fixed list of people in the `users` table, each with a password chosen on first use.
// The password only guards this device's data from other people using the same phone or browser;
// it's hashed with a per-profile salt and never leaves the device.

export type Session = { user: { id: string; username: string; displayName: string } };

type AuthState = {
  session: Session | null;
  isLoading: boolean;
  /** First use: sets the password and creates the profile's pots and categories. Returns an error message or null. */
  setPassword: (username: string, password: string) => Promise<string | null>;
  signIn: (username: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const SESSION_KEY = 'jibi.session';

type UserRow = { id: string; username: string; display_name: string; password_hash: string | null; salt: string | null };

const AuthContext = createContext<AuthState | null>(null);

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hash(password: string, salt: string) {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, `${salt}:${password}`);
}

function toSession(u: UserRow): Session {
  return { user: { id: u.id, username: u.username, displayName: u.display_name } };
}

const findUser = (username: string) => first<UserRow>('select * from users where username = ?', username);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setLoading] = useState(true);

  const start = useCallback(async (u: UserRow | null) => {
    const next = u ? toSession(u) : null;
    setCurrentUser(next?.user.id ?? null);
    if (next) await AsyncStorage.setItem(SESSION_KEY, next.user.id).catch(() => {});
    else await AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
    setSession(next);
  }, []);

  useEffect(() => {
    (async () => {
      const id = await AsyncStorage.getItem(SESSION_KEY).catch(() => null);
      const u = id ? await first<UserRow>('select * from users where id = ? and password_hash is not null', id) : null;
      setCurrentUser(u?.id ?? null);
      setSession(u ? toSession(u) : null);
      setLoading(false);
    })().catch(() => setLoading(false));
  }, []);

  const setPassword = useCallback(
    async (username: string, password: string) => {
      const u = await findUser(username);
      if (!u) return 'Unknown profile.';
      if (u.password_hash) return 'This profile already has a password.';
      const salt = toHex(getRandomBytes(16));
      const digest = await hash(password, salt);
      await write(async (db) => {
        await db.runAsync('update users set password_hash = ?, salt = ? where id = ?', digest, salt, u.id);
        for (const sql of SEED_PROFILE) await db.runAsync(sql, { $user: u.id });
      });
      await start(u);
      return null;
    },
    [start]
  );

  const signIn = useCallback(
    async (username: string, password: string) => {
      const u = await findUser(username);
      if (!u?.password_hash || !u.salt) return 'Unknown profile.';
      if ((await hash(password, u.salt)) !== u.password_hash) return 'Wrong password.';
      // Signing in with the password proves ownership, so it resets this device's Face ID lock
      // (escape hatch if the passkey was deleted or Face ID stops working).
      await AsyncStorage.removeItem(`jibi.lock.enabled.${u.id}`).catch(() => {});
      await start(u);
      return null;
    },
    [start]
  );

  const signOut = useCallback(() => start(null), [start]);

  return <AuthContext value={{ session, isLoading, setPassword, signIn, signOut }}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
