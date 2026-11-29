import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeSessionKind,
  describeUserAgent,
  formatSessionAge,
  formatSessionExpiry,
  formatSessionIp,
} from '../src/lib/session-activity.ts';

const uas = {
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36',
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadSafari:
    'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/604.1',
  macFirefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:128.0) Gecko/20100101 Firefox/128.0',
  windowsEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0',
  vscodeElectron:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Code/1.147.0 Chrome/150.0.7871.250 Electron/43.8.9 Safari/537.36',
  curl: 'curl/8.21.0',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
};

test('detects the device family from the user agent', () => {
  assert.equal(describeUserAgent(uas.windowsChrome).kind, 'desktop');
  assert.equal(describeUserAgent(uas.androidChrome).kind, 'mobile');
  assert.equal(describeUserAgent(uas.iphoneSafari).kind, 'mobile');
  assert.equal(describeUserAgent(uas.ipadSafari).kind, 'tablet');
  assert.equal(describeUserAgent(uas.curl).kind, 'cli');
  assert.equal(describeUserAgent(uas.googlebot).kind, 'bot');
});

test('reads browser and OS without confusing Electron with Chrome', () => {
  assert.deepEqual(
    [describeUserAgent(uas.windowsChrome).browser, describeUserAgent(uas.windowsChrome).os],
    ['Chrome', 'Windows'],
  );
  assert.equal(describeUserAgent(uas.windowsEdge).browser, 'Edge');
  assert.equal(describeUserAgent(uas.macFirefox).browser, 'Firefox');
  assert.equal(describeUserAgent(uas.macFirefox).os, 'macOS');
  assert.equal(describeUserAgent(uas.iphoneSafari).browser, 'Safari');
  assert.equal(describeUserAgent(uas.vscodeElectron).browser, 'Electron');
  assert.equal(describeUserAgent(uas.curl).label, 'curl di Sistem lain');
});

test('falls back to an explicit unknown device instead of an empty label', () => {
  assert.deepEqual(describeUserAgent(null), {
    kind: 'unknown',
    browser: 'Tidak diketahui',
    os: 'Tidak diketahui',
    label: 'Perangkat tidak dikenal',
  });
  assert.equal(describeUserAgent('   ').kind, 'unknown');
});

test('shortens IPv6 to the trailing groups and hides loopback', () => {
  assert.equal(formatSessionIp('0000:0000:0000:0000:0000:0000:0000:0000'), 'Jaringan lokal');
  assert.equal(formatSessionIp('127.0.0.1'), 'Jaringan lokal');
  assert.equal(formatSessionIp('::1'), 'Jaringan lokal');
  assert.equal(formatSessionIp(null), 'Tidak tercatat');
  assert.equal(formatSessionIp('103.47.132.5'), '103.47.132.5');
  assert.equal(
    formatSessionIp('2001:0db8:0000:0000:0000:0000:0000:0001'),
    '…0000:0001',
  );
});

test('formats session age in Indonesian units', () => {
  const now = new Date('2026-11-29T10:00:00Z');
  const ago = (ms) => new Date(now.getTime() - ms);
  assert.equal(formatSessionAge(ago(30_000), now), 'Baru saja');
  assert.equal(formatSessionAge(ago(5 * 60_000), now), '5 menit lalu');
  assert.equal(formatSessionAge(ago(3 * 3_600_000), now), '3 jam lalu');
  assert.equal(formatSessionAge(ago(4 * 86_400_000), now), '4 hari lalu');
  assert.equal(formatSessionAge(Number.NaN, now), 'Tidak diketahui');
});

test('formats session expiry and flags an expired session', () => {
  const now = new Date('2026-11-29T10:00:00Z');
  const ahead = (ms) => new Date(now.getTime() + ms);
  assert.equal(formatSessionExpiry(ahead(20 * 60_000), now), 'Berakhir dalam 20 menit');
  assert.equal(formatSessionExpiry(ahead(5 * 3_600_000), now), 'Berakhir dalam 5 jam');
  assert.equal(formatSessionExpiry(ahead(6 * 86_400_000), now), 'Berakhir dalam 6 hari');
  assert.equal(formatSessionExpiry(now.getTime() - 1000, now), 'Sudah berakhir');
});

test('labels every device kind in Indonesian', () => {
  assert.equal(describeSessionKind('mobile'), 'Ponsel');
  assert.equal(describeSessionKind('tablet'), 'Tablet');
  assert.equal(describeSessionKind('desktop'), 'Komputer');
  assert.equal(describeSessionKind('cli'), 'Aplikasi/CLI');
  assert.equal(describeSessionKind('bot'), 'Bot');
  assert.equal(describeSessionKind('unknown'), 'Tidak diketahui');
});
