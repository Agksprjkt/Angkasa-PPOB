// Pure helpers for the "sesi login" UI. No DB, no cookies, so both the customer
// dashboard and the admin panel can format the same rows.

export type DeviceKind = 'desktop' | 'mobile' | 'tablet' | 'cli' | 'bot' | 'unknown';

export type DeviceInfo = {
  kind: DeviceKind;
  browser: string;
  os: string;
  label: string;
};

const botPattern = /bot|crawler|spider|preview|facebookexternalhit|headless/i;

function detectBrowser(ua: string): string {
  if (/\bEdg\//i.test(ua)) return 'Edge';
  if (/\bOPR\/|\bOpera\b/i.test(ua)) return 'Opera';
  if (/\bVivaldi\//i.test(ua)) return 'Vivaldi';
  if (/\bFirefox\//i.test(ua)) return 'Firefox';
  if (/\bChrome\//i.test(ua) || /\bChromium\//i.test(ua)) {
    // Electron-based shells (VS Code, Slack) carry their own product token.
    if (/\bElectron\//i.test(ua)) return 'Electron';
    return 'Chrome';
  }
  if (/\bSafari\//i.test(ua)) return 'Safari';
  if (/^curl\//i.test(ua)) return 'curl';
  if (/\bPostmanRuntime\//i.test(ua)) return 'Postman';
  if (/\bnode\b|undici/i.test(ua)) return 'Node.js';
  return 'Peramban lain';
}

function detectOs(ua: string): string {
  if (/\bAndroid\b/i.test(ua)) return 'Android';
  if (/\biPhone\b|\biPad\b|\biPod\b/i.test(ua)) return 'iOS';
  if (/\bWindows NT\b/i.test(ua)) return 'Windows';
  if (/\bMac OS X\b|\bMacintosh\b/i.test(ua)) return 'macOS';
  if (/\bCrOS\b/i.test(ua)) return 'ChromeOS';
  if (/\bLinux\b/i.test(ua)) return 'Linux';
  return 'Sistem lain';
}

function detectKind(ua: string, browser: string): DeviceKind {
  if (!ua.trim()) return 'unknown';
  if (botPattern.test(ua)) return 'bot';
  if (browser === 'curl' || browser === 'Postman' || browser === 'Node.js') return 'cli';
  if (/\biPad\b|\bTablet\b|Android(?!.*Mobile)/i.test(ua)) return 'tablet';
  if (/\bMobi|\biPhone\b|\biPod\b|\bAndroid\b/i.test(ua)) return 'mobile';
  return 'desktop';
}

export function describeUserAgent(userAgent: string | null | undefined): DeviceInfo {
  const ua = (userAgent ?? '').trim();
  if (!ua) {
    return { kind: 'unknown', browser: 'Tidak diketahui', os: 'Tidak diketahui', label: 'Perangkat tidak dikenal' };
  }
  const browser = detectBrowser(ua);
  const os = detectOs(ua);
  const kind = detectKind(ua, browser);
  const label = `${browser} di ${os}`;
  return { kind, browser, os, label };
}

// Keeps an address readable in a narrow table cell without hiding the subnet a
// support agent needs to recognise. IPv6 is shortened to the last two groups.
export function formatSessionIp(ip: string | null | undefined): string {
  const value = (ip ?? '').trim();
  if (!value) return 'Tidak tercatat';
  if (value === '::1' || value === '127.0.0.1' || /^0{4}(:0{4}){7}$/.test(value)) {
    return 'Jaringan lokal';
  }
  if (value.includes(':')) {
    const groups = value.split(':').filter(Boolean);
    if (groups.length <= 2) return value;
    return `…${groups.slice(-2).join(':')}`;
  }
  return value;
}

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

function toMillis(value: Date | number | string): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  return new Date(value).getTime();
}

export function formatSessionAge(
  createdAt: Date | number | string,
  now: Date | number = Date.now(),
): string {
  const start = toMillis(createdAt);
  const current = toMillis(now);
  const elapsed = current - start;
  if (!Number.isFinite(elapsed)) return 'Tidak diketahui';
  if (elapsed < minute) return 'Baru saja';
  if (elapsed < hour) return `${Math.floor(elapsed / minute)} menit lalu`;
  if (elapsed < day) return `${Math.floor(elapsed / hour)} jam lalu`;
  const days = Math.floor(elapsed / day);
  if (days < 30) return `${days} hari lalu`;
  return new Date(start).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatSessionExpiry(
  expiresAt: Date | number | string,
  now: Date | number = Date.now(),
): string {
  const end = toMillis(expiresAt);
  const current = toMillis(now);
  if (!Number.isFinite(end)) return 'Tidak diketahui';
  if (end <= current) return 'Sudah berakhir';
  const remaining = end - current;
  if (remaining < hour) return `Berakhir dalam ${Math.max(1, Math.floor(remaining / minute))} menit`;
  if (remaining < day) return `Berakhir dalam ${Math.floor(remaining / hour)} jam`;
  return `Berakhir dalam ${Math.floor(remaining / day)} hari`;
}

export function describeSessionKind(kind: DeviceKind): string {
  switch (kind) {
    case 'mobile':
      return 'Ponsel';
    case 'tablet':
      return 'Tablet';
    case 'desktop':
      return 'Komputer';
    case 'cli':
      return 'Aplikasi/CLI';
    case 'bot':
      return 'Bot';
    default:
      return 'Tidak diketahui';
  }
}
