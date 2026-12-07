import 'server-only';
import { cookies } from 'next/headers';
import { BACKEND_URL } from './backend';
import { SESSION_COOKIE } from './session-cookie';

export { SESSION_COOKIE, SESSION_COOKIE_OPTIONS, SESSION_MAX_AGE } from './session-cookie';

export interface SessionUser {
  id: string;
  email: string;
  created_at: string;
}

export async function getSessionToken(): Promise<string | undefined> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE)?.value;
}

export async function getAuthenticatedUser(): Promise<SessionUser | null> {
  const token = await getSessionToken();
  if (!token) return null;

  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3_000),
    });

    if (!response.ok) return null;
    return (await response.json()) as SessionUser;
  } catch {
    return null;
  }
}
