export function createWalletRefresh(apply: (balance: number) => void) {
  let pending: Promise<void> | undefined;
  function refresh(force = false) {
    if (pending && !force) return pending;
    const request = fetch('/api/user/wallet', { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json() as { balance?: number; error?: string };
        if (!response.ok || typeof result.balance !== 'number' || !Number.isSafeInteger(result.balance)) {
          throw new Error(result.error ?? 'Saldo gagal diperbarui.');
        }
        if (pending === request) apply(result.balance);
      })
      .finally(() => {
        if (pending === request) pending = undefined;
      });
    pending = request;
    return request;
  }
  // A purchase or adjustment can return a newer balance than an outstanding poll.
  function invalidate() {
    pending = undefined;
  }
  return { refresh, invalidate };
}

export function watchWallet(refresh: () => void) {
  let timer: number | undefined;
  let lastRefresh = -Infinity;
  const request = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastRefresh < 1000) return;
    lastRefresh = Date.now();
    refresh();
  };
  const onVisibility = () => {
    window.clearInterval(timer);
    if (document.visibilityState === 'visible') {
      request();
      timer = window.setInterval(request, 60_000);
    }
  };
  onVisibility();
  window.addEventListener('focus', request);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', request);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
