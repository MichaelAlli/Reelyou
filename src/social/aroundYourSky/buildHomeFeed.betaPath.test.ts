import { areSyntheticMemberFixturesEnabled } from '@/auth/demoMode';
import { buildAroundYourSkyHomeFeed } from '@/social/aroundYourSky/buildHomeFeed';
import { isPublicSkyAvailable } from '@/mySky/buildPublicSkyView';
import { resolvePublicSkyOwnerProfile } from '@/mySky/skyIdentity';
import { resolveOrbitOwnerSkywrites } from '@/profile/orbitProfileSkywriteFixtures';
import type { CommunitiesRecord } from '@/onboarding/personalization/communities/types';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

const emptyCommunities = {
  explicitInterests: [],
  joined: [],
} as unknown as CommunitiesRecord;

function testOfflineQaStillHasFixtures() {
  delete process.env.EXPO_PUBLIC_REELYOU_API_URL;
  assert(areSyntheticMemberFixturesEnabled(), 'offline QA keeps fixtures');
  const feed = buildAroundYourSkyHomeFeed(emptyCommunities);
  assert(feed.items.length > 0, 'offline home preview can use sample activity');
  assert(resolvePublicSkyOwnerProfile('orbit-jordan')?.name === 'Jordan', 'offline Jordan fixture');
}

function testAuthBetaHidesSamplePeople() {
  process.env.EXPO_PUBLIC_REELYOU_API_URL = 'https://reellyou-api.onrender.com';
  delete process.env.EXPO_PUBLIC_REELYOU_AUTH_ENABLED;
  delete process.env.EXPO_PUBLIC_ENABLE_DEMO_MODE;
  delete process.env.EXPO_PUBLIC_ENABLE_EXPLORE_DEMO;
  assert(!areSyntheticMemberFixturesEnabled(), 'auth beta hides fixtures');
  const feed = buildAroundYourSkyHomeFeed(emptyCommunities);
  assert(feed.items.length === 0 && feed.isQuiet, 'home sample activity is quiet');
  assert(resolvePublicSkyOwnerProfile('orbit-jordan') === null, 'Jordan is not a real profile');
  assert(resolvePublicSkyOwnerProfile('demo-sky-avery') === null, 'Avery is not a real profile');
  assert(resolveOrbitOwnerSkywrites('orbit-jordan').length === 0, 'sample skywrites stay out');
  const realId = 'user-real-beta-1';
  assert(resolvePublicSkyOwnerProfile(realId)?.name === 'Sky friend', 'unnamed real member');
  assert(isPublicSkyAvailable(realId), 'real member sky is not blocked by the mock catalog');
  assert(!isPublicSkyAvailable('orbit-jordan'), 'mock sky is not available on the auth path');
  delete process.env.EXPO_PUBLIC_REELYOU_API_URL;
}

testOfflineQaStillHasFixtures();
testAuthBetaHidesSamplePeople();
testOfflineQaStillHasFixtures();
console.log('buildHomeFeed.betaPath.test.ts — ok');
