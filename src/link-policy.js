const { AUTH_HOSTS } = require('./constants.js');

const SAFE_EXTERNAL_PROTOCOLS = ['http:', 'https:'];

function parseUrl(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

function hostMatches(hostname, domain) {
  return hostname === domain || hostname.endsWith('.' + domain);
}

// OAuth/login pages stay inside the app so auth cookies land in the view's
// session partition instead of the system browser.
function isAuthUrl(url) {
  const parsed = parseUrl(url);
  if (!parsed || parsed.protocol !== 'https:') return false;
  return AUTH_HOSTS.some(({ host, paths }) =>
    hostMatches(parsed.hostname, host) &&
    (!paths || paths.some(p => parsed.pathname.startsWith(p)))
  );
}

function isSameHost(url, baseUrl) {
  const parsed = parseUrl(url);
  const base = parseUrl(baseUrl);
  return Boolean(parsed && base) && parsed.hostname === base.hostname;
}

// Custom schemes (file:, ms-msdt:, search-ms: ...) must never reach the OS shell.
function isSafeExternalUrl(url) {
  const parsed = parseUrl(url);
  return Boolean(parsed) && SAFE_EXTERNAL_PROTOCOLS.includes(parsed.protocol);
}

module.exports = { isAuthUrl, isSameHost, isSafeExternalUrl };
