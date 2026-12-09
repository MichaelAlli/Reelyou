import { areSyntheticMemberFixturesEnabled } from '@/auth/demoMode';
import { isContributionBeaconDemoEnabled, isLegacyDemoEnabled } from '@/constants/devFlags';
import { buildLegacyDemoSkywrites } from '@/legacy/legacyDemoFixtures';
import { EXPLORE_DEMO_SKYWRITES } from '@/explore/exploreDemoSkies';
import { ORBIT_PROFILE_SKYWRITE_FIXTURES } from '@/profile/orbitProfileSkywriteFixtures';
import { buildDemoContributionBeaconSkywrites } from '@/skywrite/beacon/contributionBeaconDemoFixtures';
import type { SkywriteRecord } from '@/skywrite/types';

export type { BeaconEligibleSkywrite } from '@/skywrite/beacon/beaconMatchEngine';

export function withAuthorId(record: SkywriteRecord, fallbackAuthorId: string): SkywriteRecord & {
  authorId: string;
} {
  return {
    ...record,
    authorId: record.authorId ?? fallbackAuthorId,
  };
}

/** Public catalog for beacon routing — fixtures + local posts (deduped by id). */
export function collectPublicSkywritesForBeacon(
  localPosts: readonly SkywriteRecord[],
  viewerId: string,
): Array<SkywriteRecord & { authorId: string }> {
  const byId = new Map<string, SkywriteRecord & { authorId: string }>();

  if (isContributionBeaconDemoEnabled()) {
    for (const post of buildDemoContributionBeaconSkywrites()) {
      byId.set(post.id, post);
    }
  } else if (areSyntheticMemberFixturesEnabled()) {
    for (const [ownerId, posts] of Object.entries(ORBIT_PROFILE_SKYWRITE_FIXTURES)) {
      for (const post of posts) {
        byId.set(post.id, withAuthorId(post, ownerId));
      }
    }
    for (const [ownerId, posts] of Object.entries(EXPLORE_DEMO_SKYWRITES)) {
      for (const post of posts) {
        byId.set(post.id, withAuthorId(post, ownerId));
      }
    }
  }

  if (isLegacyDemoEnabled()) {
    for (const post of buildLegacyDemoSkywrites()) {
      byId.set(post.id, post);
    }
  }

  for (const post of localPosts) {
    byId.set(post.id, withAuthorId(post, viewerId));
  }

  return [...byId.values()];
}

export function beaconSignalIdForSkywrite(skywriteId: string): string {
  return `sig-beacon-sw-${skywriteId}`;
}
