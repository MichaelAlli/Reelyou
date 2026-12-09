import { useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { LivingSkyPreviewOverlay } from '@/components/my-sky/LivingSkyPreviewOverlay';
import { MySkyRenderer } from '@/components/my-sky/MySkyRenderer';
import { MySkyStarInteractionOverlay } from '@/components/my-sky/MySkyStarInteractionOverlay';
import { PlaySkyCue } from '@/components/skywrite/PlaySkyCue';
import { SkywriteSkyOwnerHeader } from '@/components/skywrite/SkywriteSkyOwnerHeader';
import { SkywritePlayCopy } from '@/constants/skywritePlayCopy';
import { Fonts, Spacing } from '@/constants/theme';
import { resolveActiveUserId } from '@/auth/resolveActiveUserId';
import { useReelyouAuth } from '@/auth/ReelyouAuthProvider';
import { useOnboarding } from '@/onboarding';
import { mySkyPersonalTabHref } from '@/mySky/mySkyTabLanding';
import { buildPublicSkyView, resolvePublicSkyConnectionStatus } from '@/mySky/buildPublicSkyView';
import type { SkyConnectionStatus } from '@/mySky/skyIdentity';
import { loadSkyHeaderStyleId } from '@/profile/skyHeaderStylePersistence';
import type { SkyHeaderStyleId } from '@/profile/skyHeaderStyleTypes';
import { resolveOrbitOwnerSkywrites } from '@/profile/orbitProfileSkywriteFixtures';
import { isExploreDemoOwnerId } from '@/explore/exploreDemoSkies';
import { isSharedSocialPersistenceEnabled } from '@/social/sharedSocialApi';
import { fetchAuthorSkywritesFromServer } from '@/social/sharedSkywriteApi';
import { isFrontendFixtureSkywriteId } from '@/skywrite/library/frontendFixtureSkywrites';
import { buildVisitorProfileHref } from '@/profile/visitorProfileRoute';
import { usePlaySkySequenceRegistry } from '@/skywrite/play/usePlaySkySequenceRegistry';
import { pushSkyreelPlay } from '@/skywrite/play/skyreelNavigation';
import { resolveOwnerPlaySkySteps } from '@/skywrite/play/resolveOwnerPlaySkySteps';
import type { SkywriteRecord } from '@/skywrite/types';

interface SkywriteOwnerSkySnapshotPanelProps {
  ownerId: string;
  displayName: string;
  connectionStatus: SkyConnectionStatus;
  kind: 'connected' | 'suggested' | 'demo';
  ownerSkywrites?: readonly SkywriteRecord[];
  joinedCommunityIds: readonly string[];
  guidanceActive: boolean;
  /** When set, only the on-screen snapshot rotates. Omit for a single snapshot. */
  scrollOffsetY?: number;
  viewportHeight?: number;
  previewsPaused?: boolean;
  /**
   * undefined uses the owner's on-device draft.
   * null keeps automatic selection.
   * A list is an explicit preview selection and is still privacy-filtered.
   */
  featuredIdsOverride?: readonly string[] | null;
}

function SkywriteOwnerSkySnapshotPanelComponent({
  ownerId,
  displayName,
  connectionStatus,
  kind,
  ownerSkywrites,
  joinedCommunityIds,
  guidanceActive,
  scrollOffsetY = 0,
  viewportHeight,
  previewsPaused = false,
  featuredIdsOverride,
}: SkywriteOwnerSkySnapshotPanelProps) {
  const router = useRouter();
  const { user: authUser } = useReelyouAuth();
  const sessionOwnerId = resolveActiveUserId(authUser) ?? '';
  const { setMySkyExploreEnabled } = useOnboarding();
  const { width, height } = useWindowDimensions();
  const canvasWidth = width - Spacing.sm * 2;
  const panelHeight = Math.min(Math.max(Math.round(height * 0.58), 320), 520);
  const [headerStyleId, setHeaderStyleId] = useState<SkyHeaderStyleId>('starlight');
  const [sectionFrame, setSectionFrame] = useState({ y: 0, height: 0 });
  const [remoteFriendPosts, setRemoteFriendPosts] = useState<SkywriteRecord[] | null>(null);
  const { registry, ready: registryReady } = usePlaySkySequenceRegistry();
  const [canPlay, setCanPlay] = useState(false);

  useEffect(() => {
    if (!ownerId || ownerId === sessionOwnerId || isExploreDemoOwnerId(ownerId)) {
      setRemoteFriendPosts(null);
      return;
    }
    if (!isSharedSocialPersistenceEnabled()) {
      setRemoteFriendPosts(null);
      return;
    }
    let live = true;
    setRemoteFriendPosts(null);
    void fetchAuthorSkywritesFromServer(ownerId).then((posts) => {
      if (!live) return;
      setRemoteFriendPosts(posts.filter((post) => !isFrontendFixtureSkywriteId(post.id)));
    });
    return () => {
      live = false;
    };
  }, [ownerId, sessionOwnerId]);

  const ownerPosts = useMemo(() => {
    const provided = (ownerSkywrites ?? []).filter((post) => !isFrontendFixtureSkywriteId(post.id));
    if (sessionOwnerId && ownerId === sessionOwnerId) return provided;
    if (provided.length > 0) return provided.filter((post) => !post.authorId || post.authorId === ownerId);
    if (remoteFriendPosts) {
      return remoteFriendPosts.filter((post) => !post.authorId || post.authorId === ownerId);
    }
    return resolveOrbitOwnerSkywrites(ownerId);
  }, [ownerId, ownerSkywrites, remoteFriendPosts, sessionOwnerId]);

  useEffect(() => {
    void loadSkyHeaderStyleId(ownerId).then(setHeaderStyleId);
  }, [ownerId]);

  const skyView = useMemo(() => {
    return buildPublicSkyView(
      ownerId,
      connectionStatus,
      undefined,
      undefined,
      ownerPosts,
      sessionOwnerId,
    );
  }, [connectionStatus, ownerId, ownerPosts, sessionOwnerId]);

  useEffect(() => {
    if (!registryReady) {
      setCanPlay(false);
      return;
    }
    const steps = resolveOwnerPlaySkySteps({
      ownerId,
      connectionStatus,
      ownerSkywrites: ownerPosts,
      sessionOwnerId: sessionOwnerId || null,
      registry,
    });
    setCanPlay(steps.length > 0);
  }, [connectionStatus, ownerId, ownerPosts, registry, registryReady, sessionOwnerId]);

  const exploreLabel =
    sessionOwnerId && ownerId === sessionOwnerId
      ? SkywritePlayCopy.exploreFullSkySelf
      : SkywritePlayCopy.exploreFullSkyVisitor(displayName.split(' ')[0] ?? displayName);

  const metaLabel =
    kind === 'demo'
      ? 'Demo Sky'
      : kind === 'connected'
        ? 'Connected Sky'
        : 'Suggested Sky';

  const openProfile = () => {
    if (sessionOwnerId && ownerId === sessionOwnerId) {
      router.push('/(tabs)/profile' as never);
      return;
    }
    router.push(buildVisitorProfileHref(ownerId) as never);
  };

  const openFullSky = () => {
    if (sessionOwnerId && ownerId === sessionOwnerId) {
      setMySkyExploreEnabled(false);
      router.push(mySkyPersonalTabHref() as never);
      return;
    }
    router.push(`/public-sky?id=${encodeURIComponent(ownerId)}` as never);
  };

  const openPlaySky = () => {
    if (!canPlay) return;
    pushSkyreelPlay(
      router,
      `/skywrite/play?scope=owner&ownerId=${encodeURIComponent(ownerId)}&autoplay=1`,
    );
  };

  if (!skyView) {
    return (
      <View style={styles.section}>
        <SkywriteSkyOwnerHeader
          displayName={displayName}
          headerStyleId={headerStyleId}
          onPressProfile={openProfile}
          onPressIdentityStar={openProfile}
        />
        <Text style={styles.meta}>{metaLabel}</Text>
        <Text style={styles.unavailable}>This Sky isn&apos;t available in Explore right now.</Text>
      </View>
    );
  }

  const hasVisibleStars = skyView.stars.some((star) => star.type === 'skywrite' && star.sourceId);
  const tracksVisibility = viewportHeight != null;
  const previewActive =
    !tracksVisibility ||
    (viewportHeight > 0 &&
      sectionFrame.height > 0 &&
      sectionFrame.y < scrollOffsetY + viewportHeight &&
      sectionFrame.y + sectionFrame.height > scrollOffsetY);

  return (
    <View
      style={styles.section}
      onLayout={(event) => {
        const next = {
          y: event.nativeEvent.layout.y,
          height: event.nativeEvent.layout.height,
        };
        setSectionFrame((prev) =>
          prev.y === next.y && prev.height === next.height ? prev : next,
        );
      }}>
      <SkywriteSkyOwnerHeader
        displayName={displayName}
        headerStyleId={headerStyleId}
        onPressProfile={openProfile}
        onPressIdentityStar={openProfile}
      />
      <PlaySkyCue
        onPress={openPlaySky}
        disabled={!canPlay}
        disabledHint={SkywritePlayCopy.playSkyNoRecent}
      />
      <Text style={styles.meta}>{metaLabel}</Text>
      <View style={[styles.canvas, { height: panelHeight, width: canvasWidth }]}>
        {hasVisibleStars ? (
          <>
            <MySkyRenderer view={skyView} mode="resting" />
            <MySkyStarInteractionOverlay
              layoutWidth={canvasWidth}
              layoutHeight={panelHeight}
              view={skyView}
              skywrites={[...ownerPosts]}
              joinedCommunityIds={[...joinedCommunityIds]}
              guidanceActive={guidanceActive}
              showIdentityStar={false}
              visitorMode
              publicSkyOwnerId={ownerId}
              publicSkyNodes={skyView.nodes}
              publicSkyConnectionStatus={connectionStatus}
              directIdentityProfileNavigation
              allowTapDuringGesture
              focusedSkywriteImmersiveTap
            />
            <LivingSkyPreviewOverlay
              layoutWidth={canvasWidth}
              layoutHeight={panelHeight}
              stars={skyView.stars}
              posts={ownerPosts}
              ownerId={ownerId}
              active={previewActive}
              paused={previewsPaused}
              featuredIdsOverride={featuredIdsOverride}
            />
          </>
        ) : (
          <View style={styles.emptySky}>
            <Text style={styles.emptySkyText}>No visible Skywrites in this view yet.</Text>
          </View>
        )}
      </View>
      <Pressable
        onPress={openFullSky}
        accessibilityRole="button"
        accessibilityLabel={exploreLabel}
        hitSlop={10}
        style={({ pressed }) => [styles.link, pressed && styles.linkPressed]}>
        <Text style={styles.linkText}>{exploreLabel}</Text>
      </Pressable>
    </View>
  );
}

export const SkywriteOwnerSkySnapshotPanel = memo(SkywriteOwnerSkySnapshotPanelComponent);

export function connectionStatusForExploreOwner(
  ownerId: string,
  connectedActorIds: readonly string[],
): SkyConnectionStatus {
  return resolvePublicSkyConnectionStatus(ownerId, [...connectedActorIds]);
}

const styles = StyleSheet.create({
  section: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
  },
  meta: {
    fontFamily: Fonts.sans,
    fontSize: 10,
    fontWeight: '600',
    color: 'rgba(248,244,236,0.48)',
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  canvas: {
    alignSelf: 'center',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232, 200, 114, 0.18)',
    backgroundColor: 'rgba(4, 6, 16, 0.35)',
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  linkPressed: { opacity: 0.88 },
  linkText: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(232, 200, 114, 0.85)',
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  unavailable: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(248,244,236,0.75)',
    textAlign: 'center',
    marginVertical: 12,
    paddingHorizontal: 8,
  },
  emptySky: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  emptySkyText: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(248,244,236,0.65)',
    textAlign: 'center',
  },
});
