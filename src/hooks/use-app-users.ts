import { useEffect, useState } from 'react';

import { all } from '@/lib/db/client';

export type AppUser = { username: string; display_name: string; icon: string; has_password: boolean };

/** The fixed list of people who can use the app on this device, with whether each has set a password yet. */
export function useAppUsers() {
  const [state, setState] = useState<{ users: AppUser[]; error: string | null; loading: boolean }>({
    users: [],
    error: null,
    loading: true,
  });

  useEffect(() => {
    all<Omit<AppUser, 'has_password'> & { has_password: number }>(
      'select username, display_name, icon, password_hash is not null as has_password from users order by sort_order, username'
    )
      .then((rows) => setState({ users: rows.map((r) => ({ ...r, has_password: !!r.has_password })), error: null, loading: false }))
      .catch((e: Error) => setState({ users: [], error: e.message, loading: false }));
  }, []);

  return state;
}
