const ROOM_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;

export function extractRoomIdFromLocationHelper(
  loc: { pathname?: string; search?: string; hash?: string } | null,
  storageKey: string
): string | null {
  if (loc) {
    const pathname = String(loc.pathname || '').trim();
    if (pathname) {
      const pathRoomMatch = pathname.match(/^\/room\/([A-Za-z0-9_-]{3,64})\/?$/i);
      if (pathRoomMatch?.[1]) return pathRoomMatch[1].trim();
    }
    const hash = String(loc.hash || '');
    if (hash && !hash.includes('access_token=')) {
      const hashRoomParam = hash.match(/(?:^#|&)room=([A-Za-z0-9_-]{3,64})(?:&|$)/i);
      if (hashRoomParam?.[1]) return hashRoomParam[1].trim();
      const hashPathMatch = hash.match(/^#\/?room\/([A-Za-z0-9_-]{3,64})(?:[/?#]|$)/i);
      if (hashPathMatch?.[1]) return hashPathMatch[1].trim();
    }
    const search = String(loc.search || '');
    if (search && typeof URLSearchParams !== 'undefined') {
      const qRoom = new URLSearchParams(search).get('room')?.trim();
      if (qRoom && ROOM_ID_RE.test(qRoom)) return qRoom;
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      const stored = sessionStorage.getItem(storageKey)?.trim();
      if (stored && ROOM_ID_RE.test(stored)) return stored;
    } catch {
      // Ignore restricted sessionStorage
    }
  }
  return null;
}

export function clearRoomInviteUrlHelper(storageKey: string): void {
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore restricted sessionStorage
    }
  }
  if (typeof window === 'undefined' || !window.location || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (/^\/room\/[A-Za-z0-9_-]+\/?$/i.test(url.pathname)) {
      url.pathname = '/play';
      changed = true;
    }
    if (url.searchParams.has('room')) {
      url.searchParams.delete('room');
      changed = true;
    }
    if (
      url.hash &&
      !url.hash.includes('access_token=') &&
      (/^#room=/i.test(url.hash) ||
        /^#\/?room\//i.test(url.hash) ||
        /(?:^#|&)room=/i.test(url.hash))
    ) {
      url.hash = '';
      changed = true;
    }
    if (changed) {
      const nextUrl = `${url.pathname}${url.search}${url.hash}` || '/';
      window.history.replaceState(window.history.state, '', nextUrl);
    }
  } catch {
    // Ignore invalid URL environments
  }
}
