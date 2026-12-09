import { isMySkywritesLabeledDemoPost } from '@/skywrite/library/mySkywritesLabeledDemoPosts';

/** Local sample ids. These are not rows in the Skywrite database. */
export function isFrontendFixtureSkywriteId(id: string): boolean {
  if (isMySkywritesLabeledDemoPost(id)) return true;
  if (id.startsWith('qa-living-')) return true;
  return /^orbit-[a-z0-9-]+-sw-\d+$/i.test(id);
}
