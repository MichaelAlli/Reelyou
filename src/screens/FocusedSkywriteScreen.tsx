import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ContributionBeaconIndicator } from '@/components/focused-sky/ContributionBeaconIndicator';
import { ContributionBeaconQueueSheet } from '@/components/focused-sky/ContributionBeaconQueueSheet';
import { FocusedSkyQuickLauncher } from '@/components/focused-sky/FocusedSkyQuickLauncher';
import { MySkywritesIndicator } from '@/components/focused-sky/MySkywritesIndicator';
import { MySkywritesSheet } from '@/components/focused-sky/MySkywritesSheet';
import { PlaySkyCue } from '@/components/skywrite/PlaySkyCue';
import { SkywriteSkyOwnerHeader } from '@/components/skywrite/SkywriteSkyOwnerHeader';
import { primeWebAudioFromUserGesture } from '@/skywrite/media/skywriteWebAudioUnlock';
import { pushSkyreelPlay } from '@/skywrite/play/skyreelNavigation';
import { usePlaySkySequenceRegistry } from '@/skywrite/play/usePlaySkySequenceRegistry';
import { loadSkyHeaderStyleId } from '@/profile/skyHeaderStylePersistence';
import type { SkyHeaderStyleId } from '@/profile/skyHeaderStyleTypes';
import { JourneySequenceEditorSheet } from '@/components/skywrite/JourneySequenceEditorSheet';
import { JourneyTitleEditorSheet } from '@/components/skywrite/JourneyTitleEditorSheet';
import { usePersonalJourney } from '@/journey/PersonalJourneyProvider';
import { resolveJourneyPlaySteps } from '@/journey/resolveJourneyPlaySteps';
import { resolveActiveUserId } from '@/auth/resolveActiveUserId';
import { useReelyouAuth } from '@/auth/ReelyouAuthProvider';
import { SkywritePlayCopy } from '@/constants/skywritePlayCopy';
import { HomeBackdrop } from '@/components/home/HomeBackdrop';
import { HomeHeaderLogo } from '@/components/home/HomeHeaderLogo';
import { FirstStarReinforcementCard } from '@/components/my-sky/FirstStarReinforcementCard';
import { LivingSkyPreviewOverlay } from '@/components/my-sky/LivingSkyPreviewOverlay';
import { MySkyRenderer } from '@/components/my-sky/MySkyRenderer';
import { MySkyStarInteractionOverlay } from '@/components/my-sky/MySkyStarInteractionOverlay';
import { SkyStarMeaningIntroCard } from '@/components/my-sky/SkyStarMeaningIntroCard';
import { SkywriteToSkyTransition } from '@/components/my-sky/SkywriteToSkyTransition';
import { MySkyCopy } from '@/constants/mySkyCopy';
import { BottomNav } from '@/components/BottomNav';
import { CelestialArrivalMotion } from '@/constants/celestialMotion';
import { Fonts, Spacing, TabBarHeight } from '@/constants/theme';
import { applyArrivalHighlight } from '@/mySky/mySkyState';
import {
  resolveSkywriteStarMeaning,
  type SkywriteStarMeaning,
} from '@/mySky/getSkywriteStarColor';
import {
  loadMySkyStarIntroState,
  markFirstStarReinforcementSeen,
} from '@/mySky/mySkyStarIntroPersistence';
import { useMySkyStarIntro } from '@/mySky/useMySkyStarIntro';
import { useOnboarding } from '@/onboarding';
import { useContributionBeaconOverlayQueue } from '@/skywrite/beacon/useActiveContributionBeacons';
import { consumeReturnToSkyInvitationsAfterResponse } from '@/skywrite/invitations/skyInvitationFlow';
import type { MySkywritesTabId } from '@/skywrite/library/buildMySkywritesLibrary';
import { stageFocusedSkywriteComposeStars } from '@/skywrite/focusedSkyComposeSnapshot';
import {
  defaultFocusedSkywriteIds,
  resolveFocusedSkyPlaySteps,
} from '@/skywrite/play/skywritePlayLogic';
import { useSkywritePlaySequence } from '@/skywrite/play/useSkywritePlaySequence';
import { useSharedSky } from '@/sharedSky/useSharedSky';
import { buildFocusedSkywriteFocusCandidates } from '@/spatialFocus/adapters/mySkyStarFocusAdapter';
import { NavigationTipCallout } from '@/navigationTips/NavigationTipCallout';
import { navigationTipMessage } from '@/navigationTips/navigationTipsCopy';
import { useNavigationTip } from '@/navigationTips/useNavigationTip';
import { skywriteRegionPreviewPolicy } from '@/mySky/livingPreview/livingSkyPreviewController';
import { SpatialFocusHost } from '@/spatialFocus/SpatialFocusHost';

/** LOCKED FOCUSED SKYWRITE SKY — canonical shared Sky view; preserve stars, launcher, and arrival overlay flow unless explicitly authorized. */
/** LOCKED NAV 01 SKYWRITE INTEGRATION — preserve existing stars, scrolling, launcher, arrival, constellation, and tap/detail systems. */
const LIBRARY_TAB_IDS: MySkywritesTabId[] = [
  'recent',
  'journey',
  'saved',
  'archived',
  'contributed',
];

function parseLibraryTabParam(raw: string | string[] | undefined): MySkywritesTabId | null {
  const value = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] : undefined;
  if (!value) return null;
  return LIBRARY_TAB_IDS.includes(value as MySkywritesTabId) ? (value as MySkywritesTabId) : null;
}

export function FocusedSkywriteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    librarySheet?: string;
    libraryTab?: string;
    sequenceEditor?: string;
    journeyEditor?: string;
  }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const {
    communities,
    skywrites,
    guidingLightView,
    mySkyView,
    skyArrivalHandoff,
    setSkyArrivalHandoff,
    clearSkyArrivalHandoff,
    triggerConstellationReveal,
    constellationRevealCount,
    constellationRevealActive,
    constellationRevealPatternId,
    completeConstellationReveal,
    setMySkyExploreEnabled,
  } = useOnboarding();
  const joinedCommunityIds = useMemo(
    () => communities.joined.map((entry) => entry.id),
    [communities.joined],
  );
  const guidanceActive = Boolean(guidingLightView.light);
  const { focusedView, setScrollOffsetY } = useSharedSky();
  const [spatialFocusBlocked, setSpatialFocusBlocked] = useState(false);
  const [beaconSheetOpen, setBeaconSheetOpen] = useState(false);
  const [beaconQueueIndex, setBeaconQueueIndex] = useState(0);
  const [invitationResponseAck, setInvitationResponseAck] = useState(false);
  const [mySkywritesOpen, setMySkywritesOpen] = useState(false);
  const [libraryInitialTab, setLibraryInitialTab] = useState<MySkywritesTabId>('recent');
  const [journeyEditorOpen, setJourneyEditorOpen] = useState(false);
  const [journeyTitleEditorOpen, setJourneyTitleEditorOpen] = useState(false);
  const { user: authUser } = useReelyouAuth();
  const ownerUserId = resolveActiveUserId(authUser);
  const { displayTitle, settings: journeySettings, ready: journeyReady } = usePersonalJourney();
  const { state: playSequenceState } = useSkywritePlaySequence();
  const { registry, ready: registryReady } = usePlaySkySequenceRegistry();
  const [headerStyleId, setHeaderStyleId] = useState<SkyHeaderStyleId>('starlight');
  const [skyFocused, setSkyFocused] = useState(true);
  const [previewInView, setPreviewInView] = useState(true);
  const [headerBlock, setHeaderBlock] = useState(0);
  const [cueBlock, setCueBlock] = useState(0);
  const activeContributionBeacons = useContributionBeaconOverlayQueue();
  const { showSkywriteIntro, dismissSkywriteIntro } = useMySkyStarIntro();
  const [firstStarReinforcementVisible, setFirstStarReinforcementVisible] = useState(false);
  const [firstStarReinforcementMeaning, setFirstStarReinforcementMeaning] =
    useState<SkywriteStarMeaning | null>(null);

  useEffect(() => {
    if (skyArrivalHandoff?.skywriteStatus !== 'landed') return;
    const skywriteId = skyArrivalHandoff.skywriteId;
    void loadMySkyStarIntroState().then((intro) => {
      if (intro.hasSeenFirstStarReinforcement) return;
      const post = skywrites.find((entry) => entry.id === skywriteId);
      if (!post) return;
      setFirstStarReinforcementMeaning(resolveSkywriteStarMeaning(post));
      setFirstStarReinforcementVisible(true);
    });
  }, [skyArrivalHandoff?.skywriteStatus, skyArrivalHandoff?.skywriteId, skywrites]);

  const dismissFirstStarReinforcement = useCallback(() => {
    setFirstStarReinforcementVisible(false);
    setFirstStarReinforcementMeaning(null);
    void markFirstStarReinforcementSeen();
  }, []);

  useEffect(() => {
    void loadSkyHeaderStyleId(mySkyView.skyOwner.id).then(setHeaderStyleId);
  }, [mySkyView.skyOwner.id]);

  useEffect(() => {
    if (params.librarySheet === '1') {
      const tab = parseLibraryTabParam(params.libraryTab) ?? 'recent';
      setLibraryInitialTab(tab);
      setMySkywritesOpen(true);
    }
    if (params.sequenceEditor === '1' || params.journeyEditor === '1') {
      setJourneyEditorOpen(true);
    }
  }, [params.journeyEditor, params.librarySheet, params.libraryTab, params.sequenceEditor]);

  const journeySteps = useMemo(() => {
    if (!ownerUserId) return [];
    return resolveJourneyPlaySteps({
      skywrites,
      ownerUserId,
      orderedSkywriteIds: journeySettings.orderedSkywriteIds,
      singleConfigs: playSequenceState.singleBySkywriteId,
    });
  }, [
    journeySettings.orderedSkywriteIds,
    ownerUserId,
    playSequenceState.singleBySkywriteId,
    skywrites,
  ]);

  const canPlayJourney = journeyReady && journeySteps.length > 0;

  const canPlaySky = useMemo(() => {
    if (!registryReady) return false;
    const steps = resolveFocusedSkyPlaySteps(
      mySkyView.stars,
      skywrites,
      playSequenceState.focusedSky,
      playSequenceState.singleBySkywriteId,
      { playSkyRegistry: registry },
    );
    return steps.length > 0;
  }, [mySkyView.stars, playSequenceState, registry, registryReady, skywrites]);

  useFocusEffect(
    useCallback(() => {
      if (!consumeReturnToSkyInvitationsAfterResponse()) return;
      setInvitationResponseAck(true);
      setBeaconSheetOpen(true);
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      return () => {
        setMySkywritesOpen(false);
        setJourneyEditorOpen(false);
        setJourneyTitleEditorOpen(false);
      };
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      setSkyFocused(true);
      return () => setSkyFocused(false);
    }, []),
  );

  const panelHeight = Math.min(Math.round(height * 0.72), 620);
  const regionCount = Math.min(
    3,
    Math.max(1, 1 + (focusedView?.joinedGroups.length ? 1 : 0) + (focusedView?.peaceState ? 0 : 1)),
  );

  const arrivalOverlayActive = skyArrivalHandoff?.skywriteStatus === 'animating';
  const arrivalLandingPhase = skyArrivalHandoff?.skywriteStatus === 'landed';
  const skywriteNavTip = useNavigationTip(
    'skywrite_basics',
    !arrivalOverlayActive && !arrivalLandingPhase,
  );
  const freezeStarField =
    arrivalOverlayActive && Boolean(skyArrivalHandoff?.renderStarsSnapshot);

  const displayView = useMemo(() => {
    const snapshot = skyArrivalHandoff?.renderStarsSnapshot;
    const nodeId = skyArrivalHandoff?.skyNodeId ?? null;
    if (freezeStarField && snapshot) {
      return { ...mySkyView, stars: snapshot };
    }
    if (nodeId && mySkyView.stars.some((star) => star.id === nodeId)) {
      return {
        ...mySkyView,
        stars: applyArrivalHighlight(mySkyView.stars, nodeId),
      };
    }
    if (!nodeId) return mySkyView;
    return {
      ...mySkyView,
      stars: applyArrivalHighlight(mySkyView.stars, nodeId),
    };
  }, [
    freezeStarField,
    mySkyView,
    skyArrivalHandoff?.renderStarsSnapshot,
    skyArrivalHandoff?.skyNodeId,
  ]);

  const suppressConstellationFx = arrivalOverlayActive || arrivalLandingPhase;

  const openComposer = useCallback(() => {
    stageFocusedSkywriteComposeStars(mySkyView.stars);
    router.push('/skywrite/compose' as never);
  }, [mySkyView.stars, router]);

  const openPlaySky = useCallback(() => {
    primeWebAudioFromUserGesture();
    pushSkyreelPlay(router, '/skywrite/play?scope=focused&autoplay=1');
  }, [router]);

  const openJourneyPlay = useCallback(() => {
    primeWebAudioFromUserGesture();
    pushSkyreelPlay(router, '/skywrite/play?scope=journey&autoplay=1');
  }, [router]);

  const openOwnerProfile = useCallback(() => {
    router.push('/(tabs)/profile' as never);
  }, [router]);

  const openMySky = useCallback(() => {
    setMySkyExploreEnabled(false);
    router.push('/(tabs)/sky?personal=1' as never);
  }, [router, setMySkyExploreEnabled]);

  const handleArrivalComplete = useCallback(() => {
    if (!skyArrivalHandoff) return;
    setSkyArrivalHandoff({
      ...skyArrivalHandoff,
      skywriteStatus: 'landed',
    });
    const landingPauseMs = CelestialArrivalMotion.starBreathDelayMs;
    setTimeout(() => {
      triggerConstellationReveal();
      clearSkyArrivalHandoff();
    }, landingPauseMs);
  }, [clearSkyArrivalHandoff, setSkyArrivalHandoff, skyArrivalHandoff, triggerConstellationReveal]);

  const launcherBottom = TabBarHeight + Math.max(insets.bottom, Spacing.sm) + 8;
  const canvasWidth = width - Spacing.sm * 2;
  const visibleCanvas = Math.max(160, height - insets.top - (headerBlock || 200) - cueBlock - launcherBottom);
  const previewBottomClearance = Math.max(8, panelHeight - visibleCanvas);

  return (
    <View style={styles.root}>
      <HomeBackdrop />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View
          style={styles.header}
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.height);
            setHeaderBlock((prev) => (prev === next ? prev : next));
          }}>
          <HomeHeaderLogo />
          <SkywriteSkyOwnerHeader
            displayName={mySkyView.skyOwner.name}
            headerStyleId={headerStyleId}
            onPressProfile={openOwnerProfile}
            onPressIdentityStar={openOwnerProfile}
          />
          <Text style={styles.subtitle}>{SkywritePlayCopy.skySubtitle}</Text>
          <Text style={styles.hint}>{SkywritePlayCopy.playHint}</Text>
        </View>

        <View
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.height);
            setCueBlock((prev) => (prev === next ? prev : next));
          }}>
        <PlaySkyCue
          onPress={() => {
            skywriteNavTip.dismissIfLearned();
            openPlaySky();
          }}
          disabled={!canPlaySky}
          disabledHint={SkywritePlayCopy.playSkyNoRecent}
          journeyTitle={journeyReady ? displayTitle : undefined}
          onPressJourneyTitle={() => {
            skywriteNavTip.dismissIfLearned();
            if (canPlayJourney) {
              openJourneyPlay();
              return;
            }
            setLibraryInitialTab('journey');
            setMySkywritesOpen(true);
          }}
          onEditJourneyTitle={() => setJourneyTitleEditorOpen(true)}
        />
        </View>

        {skywriteNavTip.visible ? (
          <NavigationTipCallout
            compact
            message={navigationTipMessage('skywrite_basics')}
            onDismiss={skywriteNavTip.dismiss}
          />
        ) : null}

        {showSkywriteIntro && !arrivalOverlayActive && !arrivalLandingPhase ? (
          <SkyStarMeaningIntroCard
            compact
            title={MySkyCopy.starIntroSkywriteTitle}
            body={MySkyCopy.starIntroSkywriteBody}
            supportLine={MySkyCopy.starIntroSkywriteSupport}
            onDismiss={() => {
              void dismissSkywriteIntro();
            }}
          />
        ) : null}

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: launcherBottom + 88 },
          ]}
          showsVerticalScrollIndicator={false}
          onScroll={(event) => {
            const offsetY = event.nativeEvent.contentOffset.y;
            setScrollOffsetY(offsetY);
            const next = offsetY < panelHeight * 0.7;
            setPreviewInView((prev) => (prev === next ? prev : next));
          }}
          scrollEventThrottle={32}>
          {Array.from({ length: regionCount }).map((_, index) => {
            const previewPolicy = skywriteRegionPreviewPolicy(index);
            return (
            <View
              key={`sky-region-${index}`}
              style={[
                styles.canvas,
                {
                  height: panelHeight,
                  marginTop: index === 0 ? 0 : Spacing.sm,
                },
              ]}>
              <SpatialFocusHost
                layoutWidth={canvasWidth}
                layoutHeight={panelHeight}
                suppressChrome={previewPolicy.suppressFocusRing}
                hintSurface={index === 0 ? 'skywrite' : undefined}
                bottomInset={index === 0 ? 72 : 0}
                disabled={
                  previewPolicy.disableFocusBecauseRegion ||
                  arrivalOverlayActive ||
                  arrivalLandingPhase ||
                  spatialFocusBlocked
                }
                candidates={
                  index === 0
                    ? buildFocusedSkywriteFocusCandidates({
                        stars: displayView.stars,
                        identityStar: displayView.identityStar,
                        includeIdentity: true,
                        layoutWidth: canvasWidth,
                        layoutHeight: panelHeight,
                      })
                    : []
                }>
                <View
                  style={[
                    styles.parallax,
                    { transform: [{ translateY: index * -12 }] },
                  ]}>
                  <MySkyRenderer
                    view={displayView}
                    mode="resting"
                    highlightStarId={
                      index === 0 && !arrivalOverlayActive && !arrivalLandingPhase && skyArrivalHandoff?.skyNodeId
                        ? skyArrivalHandoff.skyNodeId
                        : null
                    }
                    constellationRevealCount={
                      suppressConstellationFx ? 0 : constellationRevealCount
                    }
                    constellationRevealActive={
                      suppressConstellationFx ? false : constellationRevealActive
                    }
                    revealPatternId={suppressConstellationFx ? null : constellationRevealPatternId}
                    onConstellationRevealComplete={completeConstellationReveal}
                  />
                </View>
                <MySkyStarInteractionOverlay
                  layoutWidth={canvasWidth}
                  layoutHeight={panelHeight}
                  view={displayView}
                  skywrites={skywrites}
                  joinedCommunityIds={joinedCommunityIds}
                  guidanceActive={guidanceActive}
                  showIdentityStar={index === 0}
                  allowTapDuringGesture
                  focusedSkywriteImmersiveTap={index === 0}
                  directIdentityProfileNavigation={index === 0}
                  suppressInsightPreview={index === 0}
                  onSpatialFocusBlockingChange={
                    index === 0 ? setSpatialFocusBlocked : undefined
                  }
                  onSkywriteStarOpened={index === 0 ? skywriteNavTip.dismissIfLearned : undefined}
                />
                {previewPolicy.mountPreview ? (
                  <LivingSkyPreviewOverlay
                    layoutWidth={canvasWidth}
                    layoutHeight={panelHeight}
                    stars={displayView.stars}
                    posts={skywrites}
                    ownerId={displayView.skyOwner.id}
                    protectedPoints={[
                      { x: displayView.identityStar.x, y: displayView.identityStar.y },
                    ]}
                    bottomClearance={previewBottomClearance}
                    active={previewInView && skyFocused}
                    paused={
                      spatialFocusBlocked ||
                      mySkywritesOpen ||
                      journeyEditorOpen ||
                      journeyTitleEditorOpen ||
                      beaconSheetOpen ||
                      arrivalOverlayActive ||
                      arrivalLandingPhase
                    }
                  />
                ) : null}
              </SpatialFocusHost>
            </View>
            );
          })}

          <PressableSkyExplore
            label={SkywritePlayCopy.exploreFullSkySelf}
            onPress={openMySky}
          />
        </ScrollView>
      </SafeAreaView>

      <View style={[styles.launcherDock, { bottom: launcherBottom }]} pointerEvents="box-none">
        <View style={styles.quickAccessRow}>
          <MySkywritesIndicator onPress={() => setMySkywritesOpen(true)} />
          {activeContributionBeacons.length > 0 ? (
            <ContributionBeaconIndicator
              count={activeContributionBeacons.length}
              onPress={() => setBeaconSheetOpen(true)}
            />
          ) : (
            <View style={styles.quickAccessSpacer} />
          )}
        </View>
        <FocusedSkyQuickLauncher onPress={openComposer} />
      </View>

      <ContributionBeaconQueueSheet
        visible={beaconSheetOpen}
        queue={activeContributionBeacons}
        initialIndex={beaconQueueIndex}
        onIndexChange={setBeaconQueueIndex}
        onClose={() => setBeaconSheetOpen(false)}
        responseSentAck={invitationResponseAck}
        onClearResponseSentAck={() => setInvitationResponseAck(false)}
      />

      <MySkywritesSheet
        visible={mySkywritesOpen}
        initialTab={libraryInitialTab}
        onClose={() => setMySkywritesOpen(false)}
      />

      <JourneySequenceEditorSheet
        visible={journeyEditorOpen}
        onClose={() => setJourneyEditorOpen(false)}
      />

      <JourneyTitleEditorSheet
        visible={journeyTitleEditorOpen}
        onClose={() => setJourneyTitleEditorOpen(false)}
      />

      {arrivalOverlayActive ? (
        <View style={styles.arrivalOverlay} pointerEvents="none">
          <SkywriteToSkyTransition presentation="overlay" onComplete={handleArrivalComplete} />
        </View>
      ) : null}

      {firstStarReinforcementVisible && firstStarReinforcementMeaning ? (
        <FirstStarReinforcementCard
          meaning={firstStarReinforcementMeaning}
          onDismiss={dismissFirstStarReinforcement}
        />
      ) : null}

      <BottomNav />
    </View>
  );
}

function PressableSkyExplore({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      style={({ pressed }) => [styles.exploreLinkWrap, pressed && styles.exploreLinkPressed]}>
      <Text style={styles.exploreLink}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#05070A',
  },
  safe: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    paddingTop: Spacing.sm,
    paddingBottom: 4,
    gap: 4,
  },
  title: {
    fontFamily: Fonts.serif,
    fontSize: 20,
    color: '#FFF8F0',
  },
  subtitle: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(248,244,236,0.78)',
    textAlign: 'center',
    paddingHorizontal: Spacing.lg,
  },
  hint: {
    fontFamily: Fonts.sans,
    fontSize: 11,
    lineHeight: 16,
    color: 'rgba(248,244,236,0.52)',
    textAlign: 'center',
    paddingHorizontal: Spacing.lg,
    marginTop: 2,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.sm,
  },
  canvas: {
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232, 200, 114, 0.18)',
    backgroundColor: 'rgba(4, 6, 16, 0.35)',
  },
  parallax: {
    flex: 1,
  },
  launcherDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
  },
  quickAccessRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  quickAccessSpacer: {
    width: 44,
    height: 44,
  },
  arrivalOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
  },
  exploreLinkWrap: {
    alignSelf: 'center',
    marginTop: Spacing.lg,
    marginBottom: Spacing.md,
    minHeight: 48,
    minWidth: 220,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    zIndex: 4,
  },
  exploreLinkPressed: { opacity: 0.88 },
  exploreLink: {
    textAlign: 'center',
    fontFamily: Fonts.sans,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(232, 200, 114, 0.85)',
    textDecorationLine: 'underline',
  },
});
