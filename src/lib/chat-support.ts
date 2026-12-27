export function shouldHideChatSupport(pathname: string | null) {
  if (!pathname) return false;
  return ['/admin', '/dashboard', '/agent'].some((path) =>
      pathname === path || pathname.startsWith(`${path}/`),
    );
}
