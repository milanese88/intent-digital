// Partner view (shared property links): every call to our own /api/ gets the
// share token, so the server can answer read-only for the shared property.
// Any write (POST/PUT/PATCH/DELETE) is answered locally: nothing is saved.

let installed = null;

export const PARTNER_NOT_SAVED_MESSAGE = "Partner view: you can change numbers to try scenarios, but nothing is saved.";

export function installPartnerFetch(token) {
  if (typeof window === 'undefined' || !token) return () => {};
  if (installed && installed.token === token) return installed.uninstall;
  if (installed) installed.uninstall();

  const original = window.fetch.bind(window);

  const isOwnApi = (url) => {
    try {
      const u = new URL(url, window.location.origin);
      return u.origin === window.location.origin && u.pathname.startsWith('/api/') && !u.pathname.startsWith('/api/share');
    } catch (_) {
      return false;
    }
  };

  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!isOwnApi(url)) return original(input, init);

    const method = String(init.method || (typeof input !== 'string' && input?.method) || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return Promise.resolve(new Response(JSON.stringify({ error: PARTNER_NOT_SAVED_MESSAGE, partner: true }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' }
      }));
    }
    const headers = new Headers(init.headers || (typeof input !== 'string' ? input.headers : undefined) || {});
    headers.set('x-share-token', token);
    return original(url, { ...init, headers, credentials: 'omit' });
  };

  const uninstall = () => {
    if (window.fetch !== original) window.fetch = original;
    installed = null;
  };
  installed = { token, uninstall };
  return uninstall;
}
