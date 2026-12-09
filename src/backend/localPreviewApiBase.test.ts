import { isPrivatePreviewHostname, localPreviewApiBase } from '@/backend/localPreviewApiBase';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

assert(isPrivatePreviewHostname('10.0.0.198'), 'lan preview');
assert(isPrivatePreviewHostname('localhost'), 'localhost');
assert(!isPrivatePreviewHostname('reelyou.onrender.com'), 'live site stays direct');
assert(!isPrivatePreviewHostname('reellyou-api.onrender.com'), 'live api stays direct');

assert(
  localPreviewApiBase({
    dev: true,
    hostname: '10.0.0.198',
    pageOrigin: 'http://10.0.0.198:8091',
  }) === 'http://10.0.0.198:8091',
  'lan preview uses the page origin',
);
assert(
  localPreviewApiBase({
    dev: false,
    hostname: '10.0.0.198',
    pageOrigin: 'http://10.0.0.198:8091',
  }) === null,
  'production build does not use the preview proxy',
);
assert(
  localPreviewApiBase({
    dev: true,
    hostname: 'reelyou.onrender.com',
    pageOrigin: 'https://reelyou.onrender.com',
  }) === null,
  'live hostname stays on the configured API',
);

console.log('localPreviewApiBase.test.ts ok');
