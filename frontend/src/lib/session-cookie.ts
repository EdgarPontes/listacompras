export const SESSION_COOKIE =
  process.env.NODE_ENV === 'production' ? '__Host-lista-session' : 'token';

export const SESSION_MAX_AGE = 60 * 60;

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_MAX_AGE,
  priority: 'high' as const,
};
