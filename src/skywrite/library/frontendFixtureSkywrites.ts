import { isMySkywritesLabeledDemoPost } from '@/skywrite/library/mySkywritesLabeledDemoPosts';

const FIXTURE_ID_PREFIXES = [
  'legacy-demo-sw-',
  'demo-avery-sw-',
  'demo-river-sw-',
  'demo-noor-sw-',
  'qa-living-',
];

const FIXTURE_MEDIA_MARKERS = [
  'picsum.photos/seed/reellyou-demo-sky',
  'images.unsplash.com/photo-1522202176988',
  'images.unsplash.com/photo-1507003211169',
  'commondatastorage.googleapis.com/gtv-videos-bucket/sample/',
  'soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
];

/** Local sample ids. These are not rows chosen for deletion in the database. */
export function isFrontendFixtureSkywriteId(id: string): boolean {
  if (isMySkywritesLabeledDemoPost(id)) return true;
  if (FIXTURE_ID_PREFIXES.some((prefix) => id.startsWith(prefix))) return true;
  return /^orbit-[a-z0-9-]+-sw-\d+$/i.test(id);
}

export function isFrontendFixtureMediaUri(uri: string | null | undefined): boolean {
  if (!uri) return false;
  return FIXTURE_MEDIA_MARKERS.some((marker) => uri.includes(marker));
}

export function isFrontendFixtureSkywrite(post: {
  id: string;
  media?: {
    photo?: { uri?: string | null } | null;
    video?: { uri?: string | null } | null;
    audio?: { uri?: string | null } | null;
  } | null;
}): boolean {
  if (isFrontendFixtureSkywriteId(post.id)) return true;
  return (
    isFrontendFixtureMediaUri(post.media?.photo?.uri) ||
    isFrontendFixtureMediaUri(post.media?.video?.uri) ||
    isFrontendFixtureMediaUri(post.media?.audio?.uri)
  );
}
