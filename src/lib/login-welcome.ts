export const LOGIN_WELCOME_KEY = 'ppob:login-welcome-at';
export const LOGIN_WELCOME_DURATION_MS = 10_000;

export function markLoginWelcome() {
  try {
    sessionStorage.setItem(LOGIN_WELCOME_KEY, String(Date.now()));
  } catch {
    // Session storage is optional; the account greeting still works from time.
  }
}

export function consumeLoginWelcome(now = Date.now()) {
  try {
    const value = Number(sessionStorage.getItem(LOGIN_WELCOME_KEY));
    if (!Number.isFinite(value) || value <= 0) return false;
    if (now - value > LOGIN_WELCOME_DURATION_MS) {
      sessionStorage.removeItem(LOGIN_WELCOME_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function wibGreeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now));

  if (hour >= 5 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}
