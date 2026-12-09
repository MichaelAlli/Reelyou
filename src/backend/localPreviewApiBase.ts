/** Private-preview hostnames only. The live site is never included. */
export function isPrivatePreviewHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '127.0.0.1') return true;
  if (/^10(?:\.\d{1,3}){3}$/.test(host)) return true;
  if (/^192\.168(?:\.\d{1,3}){2}$/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2}$/.test(host)) return true;
  return false;
}

/**
 * On a local preview, call the dev server (same origin) so the phone is not
 * blocked by the live API allowlist. Production keeps the configured API URL.
 */
export function localPreviewApiBase(input: {
  dev: boolean;
  hostname: string | null;
  pageOrigin: string | null;
}): string | null {
  if (!input.dev || !input.hostname || !input.pageOrigin) return null;
  if (!isPrivatePreviewHostname(input.hostname)) return null;
  return input.pageOrigin.replace(/\/$/, '');
}
