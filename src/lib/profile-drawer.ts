type ProfileDrawerListener = () => void;

const listeners = new Set<ProfileDrawerListener>();

export function subscribeProfileDrawer(listener: ProfileDrawerListener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function toggleProfileDrawer() {
  for (const listener of listeners) listener();
}
