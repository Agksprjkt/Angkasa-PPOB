import { NextResponse, type NextRequest } from 'next/server';
import { guardExternalFrontendApi } from '@/lib/server/frontend-api-guard';
import { getAuth } from '@/lib/server/auth';
import { listActiveDevices } from '@/lib/server/sessions';
import {
  isDeviceLimitExceeded,
  isDeviceLimitedRole,
  MAX_ACTIVE_DEVICES,
} from '@/lib/session-devices';
import { getStorefrontEnabled } from '@/lib/server/system-config';

const deviceManagementPath = '/kelola-perangkat';
const deviceManagementApiPath = '/api/user/devices';

// Runs on every page request so a dashboard change applies immediately. Next
// always runs this proxy on the Node.js runtime, which is why the switch can be
// read from the system-config file.
//
// Closing the storefront closes the *shop*, not people's accounts: the admin
// area, the customer/agent dashboards, and the API stay reachable. Each of those
// already enforces its own session check, so allowing the path here leaks
// nothing.
const publicPrefixes = [
  '/kelola-perangkat',
  '/admin',
  '/dashboard',
  '/agent',
  '/api',
  '/_next',
  '/icons',
  '/favicon.ico',
];

const staticFilePattern = /\.(?:svg|png|jpg|jpeg|webp|gif|ico|txt|xml|webmanifest|json|css|js|map)$/i;

function isAllowedPath(pathname: string) {
  return publicPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  ) || staticFilePattern.test(pathname);
}

function isDeviceLimitExemptPath(pathname: string) {
  return pathname === deviceManagementPath
    || pathname.startsWith(`${deviceManagementPath}/`)
    || pathname === deviceManagementApiPath
    || pathname === '/api/auth'
    || pathname.startsWith('/api/auth/')
    || pathname.startsWith('/_next/')
    || pathname.startsWith('/icons/')
    || pathname === '/favicon.ico'
    || pathname === '/lupa-sandi'
    || pathname.startsWith('/lupa-sandi/')
    || pathname === '/lupa-pin'
    || pathname.startsWith('/lupa-pin/')
    || pathname === '/reset-password'
    || pathname.startsWith('/reset-password/')
    || (!pathname.startsWith('/api/') && staticFilePattern.test(pathname));
}

async function guardDeviceLimit(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isDeviceLimitExemptPath(pathname)) return null;
  if (/^Bearer\s/i.test(request.headers.get('authorization') ?? '')) return null;
  if (!request.cookies.getAll().some(({ name }) => name.endsWith('better-auth.session_token'))) {
    return null;
  }

  try {
    const session = await getAuth().api.getSession({ headers: request.headers });
    if (!session || !isDeviceLimitedRole(session.user.role)) {
      return null;
    }

    const devices = await listActiveDevices(session.user.id, session.session.id);
    if (!isDeviceLimitExceeded(devices.length)) return null;

    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        {
          error: 'DEVICE_LIMIT_REACHED',
          limit: MAX_ACTIVE_DEVICES,
          redirectTo: deviceManagementPath,
        },
        { status: 423, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    const managementUrl = request.nextUrl.clone();
    managementUrl.pathname = deviceManagementPath;
    managementUrl.search = '';
    return NextResponse.redirect(managementUrl);
  } catch (error) {
    console.error(
      '[DEVICE_LIMIT_CHECK_FAILED]',
      error instanceof Error ? error.message : 'Unknown session lookup error',
    );
    return NextResponse.json(
      { error: 'DEVICE_LIMIT_CHECK_UNAVAILABLE' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
}

export async function proxy(request: NextRequest) {
  const frontendApiResponse = await guardExternalFrontendApi(request);
  if (frontendApiResponse) return frontendApiResponse;

  const deviceLimitResponse = await guardDeviceLimit(request);
  if (deviceLimitResponse) return deviceLimitResponse;

  if (getStorefrontEnabled()) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (isAllowedPath(pathname)) return NextResponse.next();

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = '/admin/login';
  loginUrl.search = '';
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
