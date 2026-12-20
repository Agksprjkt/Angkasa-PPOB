// Better-auth rate limits per client IP, but it resolves that IP from a single
// `x-forwarded-for` value: behind more than one proxy hop it returns null and every
// client shares one bucket, so an attacker can lock everyone out instead of
// themselves. These limits run before the auth handler and use the same
// first-entry convention as every other endpoint, so the protection does not
// depend on how many hops the request crossed.

export type AuthLimitRule = {
  /** Requests allowed per window. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
};

const minute = 60_000;

// Keys are the better-auth endpoint paths, matched by prefix so a suffix added by
// the plugin still hits the rule.
export const authLimitRules: Array<{ path: string; rule: AuthLimitRule }> = [
  // Password guessing is the expensive attack: ten tries per five minutes per IP.
  { path: '/sign-in/phone-number', rule: { max: 10, windowMs: 5 * minute } },
  { path: '/sign-in/email', rule: { max: 10, windowMs: 5 * minute } },
  { path: '/sign-in/social', rule: { max: 10, windowMs: 5 * minute } },
  { path: '/link-social', rule: { max: 5, windowMs: 10 * minute } },
  { path: '/sign-up/email', rule: { max: 5, windowMs: 5 * minute } },
  { path: '/send-verification-email', rule: { max: 3, windowMs: 30 * minute } },
  { path: '/change-email', rule: { max: 3, windowMs: 30 * minute } },
  { path: '/sign-up/phone-number', rule: { max: 5, windowMs: 5 * minute } },
  // Every OTP costs money and can spam a real phone, so it is the tightest rule.
  { path: '/phone-number/send-otp', rule: { max: 3, windowMs: 10 * minute } },
  { path: '/phone-number/verify', rule: { max: 10, windowMs: 10 * minute } },
  { path: '/phone-number/request-password-reset', rule: { max: 3, windowMs: 10 * minute } },
  { path: '/phone-number/reset-password', rule: { max: 5, windowMs: 10 * minute } },
  { path: '/request-password-reset', rule: { max: 3, windowMs: 10 * minute } },
  { path: '/reset-password', rule: { max: 5, windowMs: 10 * minute } },
];

/**
 * The path below `/api/auth`, so `/api/auth/sign-in/phone-number` becomes
 * `/sign-in/phone-number`.
 */
export function authEndpointPath(pathname: string) {
  const marker = '/api/auth';
  const index = pathname.indexOf(marker);
  if (index === -1) return null;
  const rest = pathname.slice(index + marker.length);
  return rest.startsWith('/') ? rest : `/${rest}`;
}

export function authLimitRuleFor(pathname: string) {
  const path = authEndpointPath(pathname);
  if (!path) return null;
  return authLimitRules.find((entry) => path === entry.path || path.startsWith(`${entry.path}/`)) ?? null;
}

/** Rate-limit key for one endpoint and client. */
export function authLimitKey(pathname: string, address: string) {
  const path = authEndpointPath(pathname) ?? pathname;
  return `ppob:rate:auth:${path}:${address}`;
}
