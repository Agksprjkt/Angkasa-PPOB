import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains',
  },
];

const nextConfig = {
  agentRules: false,
  reactStrictMode: true,
  turbopack: {
    root: projectRoot,
  },
  experimental: {
    authInterrupts: true,
    // The proxy clones every request body to buffer it, capped at 10 MB by
    // default. The nightly backup uploads an ~11 MB Unix archive to
    // /api/internal/telegram, so a partial body arrived and FormData parsing
    // failed with a 500. Keep this just above the route's own 50 MB guard: the
    // archive is already verified on the host before it is sent, and Telegram
    // refuses bot uploads past 50 MB anyway.
    proxyClientMaxBodySize: '52mb',
  },
  // Only IndexNow key files need a text response. Let the App Router handle missing pages.
  async rewrites() {
    return [{ source: '/:key([a-zA-Z0-9_-]{8,128}).txt', destination: '/api/indexnow/:key' }];
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // Contact used to live as a legal document; keep old links working.
  async redirects() {
    return [
      { source: '/legal/kontak', destination: '/kontak', permanent: true },
    ];
  },
};

export default nextConfig;
