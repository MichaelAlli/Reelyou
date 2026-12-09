import { areSyntheticMemberFixturesEnabled, isExplicitDevDemoModeEnabled } from '@/auth/demoMode';
import { currentUser, orbitUsers } from '@/data/mockData';
import {
  EXPLORE_DEMO_NORTH_STARS,
  isExploreDemoOwnerId,
} from '@/explore/exploreDemoSkies';
import { isDemoVisitorMutualProfileOwner } from '@/profile/profileMutualConnectionsDemo';
import { resolveOrbitOwnerSkywrites } from '@/profile/orbitProfileSkywriteFixtures';
import type { SkywriteRecord } from '@/skywrite/types';
import { applyPatternVisibility, applyVisibilityToNodes } from '@/mySky/applySkyNodeVisibility';
import { EMPTY_SKY_EVOLUTION } from '@/mySky/skyEvolution';
import { buildMySkyViewFromSources, type MySkySources } from '@/mySky/mySkyState';
import {
  resolvePublicSkyOwnerProfile,
  type SkyConnectionStatus,
  type SkyOwnerProfile,
} from '@/mySky/skyIdentity';
import { filterPublicSkyView } from '@/mySky/skyPublicVisibility';
import { DEFAULT_MY_SKY_VISIBLE_LAYERS } from '@/mySky/skyLayers';
import {
  canViewPublicSky,
  isSkyDiscoverable,
  resolveSkyVisibilitySettingsForOwner,
  type SkyVisibilitySettings,
} from '@/mySky/skyVisibilitySettings';
import type { MySkyView } from '@/mySky/types';

/** Beta placeholder north stars — public-facing only. */
const PUBLIC_NORTH_STARS: Record<string, string> = {
  'orbit-jordan': 'Building confidence one step at a time.',
  'orbit-1': 'Healing through entrepreneurship and creative courage.',
  'orbit-2': 'Making art that honors faith and everyday beauty.',
  'orbit-3': 'Helping others find purpose in small, brave steps.',
  'orbit-4': 'Creativity as a path to meaningful work.',
  'orbit-5': 'Faith, healing, and showing up with heart.',
};

const PUBLIC_VISITOR_LAYERS = {
  ...DEFAULT_MY_SKY_VISIBLE_LAYERS,
  stars: true,
  communities: true,
  connections: false,
  growth: false,
  guidance: false,
  impact: true,
  history: false,
};

export function resolvePublicSkyConnectionStatus(
  userId: string,
  connectedActorIds: string[],
): SkyConnectionStatus {
  return connectedActorIds.includes(userId) ? 'connected' : 'none';
}

function resolveNorthStarVision(userId: string): string {
  if (isExploreDemoOwnerId(userId)) {
    return EXPLORE_DEMO_NORTH_STARS[userId]?.trim() ?? '';
  }
  if (isDemoVisitorMutualProfileOwner(userId)) {
    return 'Demo visitor profile — shared skies preview only.';
  }
  return PUBLIC_NORTH_STARS[userId]?.trim() ?? '';
}

function resolvePublicSkyOwnerSkywrites(
  userId: string,
  ownerSkywrites?: readonly SkywriteRecord[] | null,
  sessionOwnerId?: string | null,
): SkywriteRecord[] {
  if (ownerSkywrites && ownerSkywrites.length > 0) {
    return [...ownerSkywrites];
  }
  if (sessionOwnerId && userId === sessionOwnerId) {
    return [];
  }
  if (isExplicitDevDemoModeEnabled() && userId === currentUser.id) {
    return [];
  }
  return resolveOrbitOwnerSkywrites(userId);
}

export function buildPublicSkyView(
  userId: string,
  connectionStatus: SkyConnectionStatus = 'none',
  ownerVisibilitySettings?: SkyVisibilitySettings | null,
  previewNorthStarVision?: string | null,
  ownerSkywrites?: readonly SkywriteRecord[] | null,
  sessionOwnerId?: string | null,
): MySkyView | null {
  const owner = resolvePublicSkyOwnerProfile(userId, connectionStatus);
  if (!owner) return null;

  const visibilitySettings = resolveSkyVisibilitySettingsForOwner(
    userId,
    ownerVisibilitySettings,
  );
  const isConnected = connectionStatus === 'connected';
  if (!canViewPublicSky(visibilitySettings, isConnected)) return null;

  const northStarVision =
    previewNorthStarVision?.trim() || resolveNorthStarVision(userId);

  const sources: MySkySources = {
    northStarVision,
    skywrites: resolvePublicSkyOwnerSkywrites(userId, ownerSkywrites, sessionOwnerId),
    joinedCommunities: [],
    connectionActivities: [],
    participatingCommunityIds: [],
    growthGoals: [],
    guidance: null,
    impactActivities: [],
    evolution: EMPTY_SKY_EVOLUTION,
    lastUpdatedAt: null,
    skyOwner: owner,
  };

  const rawView = buildMySkyViewFromSources(sources, PUBLIC_VISITOR_LAYERS);
  const stampedNodes = applyVisibilityToNodes(rawView.nodes, visibilitySettings);
  const stampedPatterns = applyPatternVisibility(rawView.patterns, visibilitySettings);
  const stampedView = {
    ...rawView,
    nodes: stampedNodes,
    patterns: stampedPatterns,
    stars: rawView.stars.map((star) => {
      const node = stampedNodes.find((entry) => entry.id === star.id);
      return node?.visibility ? { ...star, visibility: node.visibility } : star;
    }),
  };
  const filtered = filterPublicSkyView(stampedView, connectionStatus, visibilitySettings);

  return {
    ...filtered,
    northStar: { originalVision: sources.northStarVision },
    skyOwner: {
      ...owner,
      northStarSummary: sources.northStarVision || undefined,
    },
  };
}

export function buildPublicSkyViewForOwner(owner: SkyOwnerProfile): MySkyView | null {
  return buildPublicSkyView(owner.id, owner.connectionStatus ?? 'none');
}

export function isPublicSkyAvailable(
  userId: string,
  ownerVisibilitySettings?: SkyVisibilitySettings | null,
  sessionOwnerId?: string | null,
): boolean {
  if (sessionOwnerId && userId === sessionOwnerId) {
    const settings = resolveSkyVisibilitySettingsForOwner(userId, ownerVisibilitySettings);
    return settings.skyVisibility !== 'private';
  }
  if (isExplicitDevDemoModeEnabled() && userId === currentUser.id) {
    const settings = resolveSkyVisibilitySettingsForOwner(userId, ownerVisibilitySettings);
    return settings.skyVisibility !== 'private';
  }
  if (!areSyntheticMemberFixturesEnabled()) {
    if (
      isExploreDemoOwnerId(userId) ||
      isDemoVisitorMutualProfileOwner(userId) ||
      orbitUsers.some((user) => user.id === userId)
    ) {
      return false;
    }
    const settings = resolveSkyVisibilitySettingsForOwner(userId, ownerVisibilitySettings);
    return settings.skyVisibility !== 'private';
  }
  if (isExploreDemoOwnerId(userId)) return true;
  if (isDemoVisitorMutualProfileOwner(userId)) return true;
  if (!orbitUsers.some((user) => user.id === userId) && !sessionOwnerId) return false;
  if (!orbitUsers.some((user) => user.id === userId) && sessionOwnerId && userId !== sessionOwnerId) {
    return false;
  }
  const settings = resolveSkyVisibilitySettingsForOwner(userId, ownerVisibilitySettings);
  return settings.skyVisibility !== 'private';
}

export function isPublicSkyDiscoverable(
  userId: string,
  ownerVisibilitySettings?: SkyVisibilitySettings | null,
): boolean {
  if (!areSyntheticMemberFixturesEnabled()) {
    if (isExploreDemoOwnerId(userId) || orbitUsers.some((user) => user.id === userId)) return false;
    const settings = resolveSkyVisibilitySettingsForOwner(userId, ownerVisibilitySettings);
    return isSkyDiscoverable(settings);
  }
  if (isExploreDemoOwnerId(userId)) return true;
  if (isDemoVisitorMutualProfileOwner(userId)) return false;
  if (!orbitUsers.some((user) => user.id === userId)) return false;
  const settings = resolveSkyVisibilitySettingsForOwner(userId, ownerVisibilitySettings);
  return isSkyDiscoverable(settings);
}

export type { SkyOwnerProfile };
