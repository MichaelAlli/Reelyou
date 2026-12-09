import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';

import { useReelyouAuth } from '@/auth/ReelyouAuthProvider';
import { resolveActiveUserId } from '@/auth/resolveActiveUserId';
import { Fonts } from '@/constants/theme';
import { useReelyouConnect } from '@/connect/ReelyouConnectProvider';
import { useQaPreviewMode } from '@/qa/QaPreviewContext';
import { preserveQaPreviewRedirectHref } from '@/qa/preserveQaPreviewRedirectHref';
import { useLivingSkyHighlightPreference } from '@/mySky/livingPreview/livingSkyFeaturedDraft';
import { placeLivingSkyPreview } from '@/mySky/livingPreview/livingSkyPreviewPlacement';
import {
  createLivingSkyCycleState,
  livingSkyPreviewIndexAfterStep,
  livingSkyRotationEnabled,
  livingSkySideNavRects,
  nextLivingSkyPreviewIndex,
  LIVING_SKY_PREVIEW_FADE_MS,
  LIVING_SKY_PREVIEW_INTERVAL_MS,
  type LivingSkyCycleState,
  type LivingSkyPreviewDrive,
  type LivingSkyPreviewStep,
} from '@/mySky/livingPreview/livingSkyPreviewRotation';
import {
  clearLivingSkyPreviewReturn,
  saveLivingSkyPreviewReturn,
  takeLivingSkyPreviewReturn,
} from '@/mySky/livingPreview/livingSkyPreviewSession';
import {
  resolveLivingSkyPreviewTarget,
  selectLivingSkyFeaturedMoments,
} from '@/mySky/livingPreview/livingSkyPreviewSelection';
import type { LivingSkyPreviewStarRef } from '@/mySky/livingPreview/livingSkyPreviewTypes';
import { isModerationContentSuppressedSync } from '@/moderation/moderationContentRegistry';
import { isFollowingSkyUser } from '@/social/skyFollow/skyFollowLogic';
import { openSkywritePostView } from '@/skywrite/openSkywritePostView';
import { resolvePrimaryMediaStepIndex } from '@/skywrite/play/skywritePlayLogic';
import { useSkywriteLibrary } from '@/skywrite/library/SkywriteLibraryProvider';
import type { SkywriteRecord } from '@/skywrite/types';

interface LivingSkyPreviewOverlayProps {
  layoutWidth: number;
  layoutHeight: number;
  stars: readonly LivingSkyPreviewStarRef[];
  posts: readonly SkywriteRecord[];
  ownerId: string;
  /** Normalized points that must stay clear, such as the identity star. */
  protectedPoints?: readonly { x: number; y: number }[];
  /** Pixels at the bottom of this canvas that overlap a dock or tab bar. */
  bottomClearance?: number;
  /** Snapshot is on screen and the app is the active view. */
  active?: boolean;
  /** User is scrolling, opening a sheet, or exploring stars. */
  paused?: boolean;
  /**
   * undefined: owner's device draft when this viewer owns the sky.
   * null: automatic.
   * list: explicit ids for this sky (still privacy-filtered). QA only when not the owner.
   */
  featuredIdsOverride?: readonly string[] | null;
}

function LivingSkyPreviewOverlayComponent({
  layoutWidth,
  layoutHeight,
  stars,
  posts,
  ownerId,
  protectedPoints = [],
  bottomClearance = 8,
  active = true,
  paused = false,
  featuredIdsOverride,
}: LivingSkyPreviewOverlayProps) {
  const router = useRouter();
  const qaPreview = useQaPreviewMode();
  const { user } = useReelyouAuth();
  const viewerId = resolveActiveUserId(user) ?? '';
  const viewerIsOwner = Boolean(viewerId) && viewerId === ownerId;
  const { skyFollowGraph, messages, preferences } = useReelyouConnect();
  const library = useSkywriteLibrary();
  const highlightPreference = useLivingSkyHighlightPreference(
    ownerId,
    viewerIsOwner && featuredIdsOverride === undefined,
  );
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const [appActive, setAppActive] = useState(
    () => Platform.OS === 'web' || AppState.currentState === 'active',
  );
  const [pageVisible, setPageVisible] = useState(true);
  const [holding, setHolding] = useState(false);
  const [screenFocused, setScreenFocused] = useState(true);
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [index, setIndex] = useState(0);
  const [drive, setDrive] = useState<LivingSkyPreviewDrive>('auto');
  const [manualTick, setManualTick] = useState(0);
  const [cycle, setCycle] = useState<LivingSkyCycleState>(createLivingSkyCycleState);
  const driveRef = useRef(drive);
  const pendingStepRef = useRef<LivingSkyPreviewStep | null>(null);
  const transitionRef = useRef(false);
  driveRef.current = drive;
  const cycleRef = useRef(cycle);
  const opacity = useRef(new Animated.Value(1)).current;
  const countRef = useRef(0);
  const openedRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setSystemReducedMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReducedMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const sync = () => setPageVisible(document.visibilityState !== 'hidden');
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  const unavailableIds = useMemo(() => {
    const ids = new Set<string>(failedIds);
    for (const post of posts) {
      if (library.isContentDeleted(post.id) || library.isArchived(post.id)) ids.add(post.id);
      if (isModerationContentSuppressedSync('skywrite', post.id)) ids.add(post.id);
    }
    return ids;
  }, [failedIds, library, posts]);

  const manualIds = useMemo(() => {
    if (featuredIdsOverride === null) return null;
    if (featuredIdsOverride) return featuredIdsOverride;
    if (viewerIsOwner && highlightPreference.mode === 'manual') return highlightPreference.ids;
    return null;
  }, [featuredIdsOverride, highlightPreference.ids, highlightPreference.mode, viewerIsOwner]);

  const postClockKey = posts.map((post) => `${post.id}:${post.createdAt ?? ''}`).join('|');
  const [highlightNowMs, setHighlightNowMs] = useState(() => Date.now());
  useEffect(() => {
    setHighlightNowMs(Date.now());
  }, [postClockKey]);

  const selection = useMemo(
    () =>
      selectLivingSkyFeaturedMoments({
        stars,
        posts,
        skyOwnerId: ownerId,
        viewerIsOwner,
        access: {
          viewerId: viewerId || 'visitor',
          viewerFollowsAuthor: viewerId ? isFollowingSkyUser(skyFollowGraph, viewerId, ownerId) : false,
          authorFollowsViewer: viewerId ? isFollowingSkyUser(skyFollowGraph, ownerId, viewerId) : false,
          viewerBlockedAuthor: messages.blockedUserIds.includes(ownerId),
        },
        manualIds,
        unavailableIds,
        nowMs: highlightNowMs,
      }),
    [
      manualIds,
      messages.blockedUserIds,
      ownerId,
      posts,
      skyFollowGraph,
      stars,
      highlightNowMs,
      unavailableIds,
      viewerId,
      viewerIsOwner,
    ],
  );

  const momentKey = selection.moments.map((moment) => moment.postId).join('|');
  const moments = selection.moments;
  countRef.current = moments.length;
  const safeIndex = moments.length === 0 ? 0 : index % moments.length;
  const moment = moments[safeIndex] ?? null;

  const leftSkyRef = useRef(false);

  useEffect(() => {
    const restored = takeLivingSkyPreviewReturn(ownerId);
    if (restored) {
      const shown = createLivingSkyCycleState();
      shown.index = restored.index;
      driveRef.current = restored.drive;
      cycleRef.current = shown;
      setDrive(restored.drive);
      setIndex(restored.index);
      setCycle(shown);
      opacity.setValue(1);
      return;
    }
    if (driveRef.current === 'manual') {
      const shown = createLivingSkyCycleState();
      const maxIndex = Math.max(moments.length - 1, 0);
      shown.index = Math.min(cycleRef.current.index, maxIndex);
      cycleRef.current = shown;
      setIndex(shown.index);
      setCycle(shown);
      return;
    }
    const reset = createLivingSkyCycleState();
    driveRef.current = 'auto';
    cycleRef.current = reset;
    setDrive('auto');
    setCycle(reset);
    setIndex(0);
    opacity.setValue(1);
  }, [momentKey, moments.length, opacity, ownerId]);

  const reducedMotion =
    systemReducedMotion || preferences.accessibilityPreferences.preferReducedMotion;
  const rotationPaused = paused || holding || !active || !screenFocused || !appActive || !pageVisible;
  const autoOn = livingSkyRotationEnabled({
    count: moments.length,
    paused: rotationPaused,
    reducedMotion,
    drive,
  });

  useEffect(() => {
    if (!autoOn) return;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const clearTimers = () => {
      if (holdTimer) clearTimeout(holdTimer);
      if (fadeTimer) clearTimeout(fadeTimer);
      holdTimer = null;
      fadeTimer = null;
    };
    const fadeMs = reducedMotion ? 0 : LIVING_SKY_PREVIEW_FADE_MS;
    const arm = () => {
      clearTimers();
      if (cancelled || driveRef.current !== 'auto') return;
      opacity.setValue(1);
      holdTimer = setTimeout(() => {
        if (cancelled || driveRef.current !== 'auto') return;
        Animated.timing(opacity, {
          toValue: 0,
          duration: fadeMs,
          useNativeDriver: true,
        }).start();
        fadeTimer = setTimeout(() => {
          if (cancelled || driveRef.current !== 'auto') return;
          const nextIndex = nextLivingSkyPreviewIndex(cycleRef.current.index, countRef.current);
          const shown = createLivingSkyCycleState();
          shown.index = nextIndex;
          cycleRef.current = shown;
          setIndex(nextIndex);
          setCycle(shown);
          opacity.setValue(0);
          Animated.timing(opacity, {
            toValue: 1,
            duration: fadeMs,
            useNativeDriver: true,
          }).start();
          fadeTimer = setTimeout(() => {
            if (!cancelled && driveRef.current === 'auto') arm();
          }, fadeMs);
        }, fadeMs);
      }, LIVING_SKY_PREVIEW_INTERVAL_MS);
    };
    arm();
    return () => {
      cancelled = true;
      clearTimers();
      opacity.stopAnimation();
    };
  }, [autoOn, momentKey, opacity, reducedMotion]);

  useEffect(() => {
    const step = pendingStepRef.current;
    if (step == null || drive !== 'manual') return;
    pendingStepRef.current = null;
    if (countRef.current <= 1) return;
    let cancelled = false;
    let swapTimer: ReturnType<typeof setTimeout> | null = null;
    let doneTimer: ReturnType<typeof setTimeout> | null = null;
    transitionRef.current = true;
    const fadeMs = reducedMotion ? 0 : LIVING_SKY_PREVIEW_FADE_MS;
    const nextIndex = livingSkyPreviewIndexAfterStep(cycleRef.current.index, countRef.current, step);
    opacity.stopAnimation();
    Animated.timing(opacity, {
      toValue: 0,
      duration: fadeMs,
      useNativeDriver: true,
    }).start();
    swapTimer = setTimeout(() => {
      if (cancelled) return;
      const shown = createLivingSkyCycleState();
      shown.index = nextIndex;
      cycleRef.current = shown;
      setIndex(nextIndex);
      setCycle(shown);
      opacity.setValue(0);
      Animated.timing(opacity, {
        toValue: 1,
        duration: fadeMs,
        useNativeDriver: true,
      }).start();
      doneTimer = setTimeout(() => {
        if (!cancelled) transitionRef.current = false;
      }, fadeMs);
    }, fadeMs);
    return () => {
      cancelled = true;
      if (swapTimer) clearTimeout(swapTimer);
      if (doneTimer) clearTimeout(doneTimer);
      transitionRef.current = false;
    };
  }, [drive, manualTick, opacity, reducedMotion]);

  const stepManual = (step: LivingSkyPreviewStep) => {
    if (moments.length <= 1 || transitionRef.current) return;
    pendingStepRef.current = step;
    if (driveRef.current !== 'manual') {
      driveRef.current = 'manual';
      setDrive('manual');
    }
    setManualTick((value) => value + 1);
  };

  useEffect(() => {
    if (!active) return;
    setHolding(false);
  }, [active]);

  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      setHolding(false);
      const restored = takeLivingSkyPreviewReturn(ownerId);
      if (restored) {
        const shown = createLivingSkyCycleState();
        shown.index = restored.index;
        driveRef.current = restored.drive;
        cycleRef.current = shown;
        setDrive(restored.drive);
        setIndex(restored.index);
        setCycle(shown);
        opacity.setValue(1);
      } else if (leftSkyRef.current) {
        const reset = createLivingSkyCycleState();
        driveRef.current = 'auto';
        cycleRef.current = reset;
        setDrive('auto');
        setIndex(0);
        setCycle(reset);
        opacity.setValue(1);
      }
      leftSkyRef.current = false;
      openedRef.current = false;
      return () => {
        setScreenFocused(false);
        if (openedRef.current) {
          saveLivingSkyPreviewReturn({
            ownerId,
            drive: driveRef.current,
            index: cycleRef.current.index,
          });
          leftSkyRef.current = false;
        } else {
          clearLivingSkyPreviewReturn(ownerId);
          leftSkyRef.current = true;
        }
      };
    }, [opacity, ownerId]),
  );

  if (!moment || layoutWidth <= 0 || layoutHeight <= 0 || cycle.phase === 'hidden') return null;

  const frame = placeLivingSkyPreview({
    starX: moment.starX,
    starY: moment.starY,
    width: layoutWidth,
    height: layoutHeight,
    bottomClearance,
    protectedPoints,
  });
  if (!frame) return null;

  const openMoment = () => {
    const target = resolveLivingSkyPreviewTarget(moment.postId);
    const post = posts.find((entry) => entry.id === target.skywriteId);
    if (!post || post.id !== moment.postId) return;
    openedRef.current = true;
    setHolding(true);
    if (qaPreview.active) {
      const href = preserveQaPreviewRedirectHref(
        `/skywrite/moment?skywriteId=${encodeURIComponent(post.id)}&step=${resolvePrimaryMediaStepIndex(post)}`,
        { qaPreviewActive: true },
      );
      router.push(href as never);
      return;
    }
    openSkywritePostView(router, post);
  };

  const glow = /^#[0-9A-Fa-f]{6}$/.test(moment.starColor) ? `${moment.starColor}73` : 'rgba(255,213,122,0.45)';
  const webPanStyle: ViewStyle | null =
    Platform.OS === 'web' ? ({ touchAction: 'pan-y' } as ViewStyle) : null;
  const sideNav =
    moments.length > 1
      ? livingSkySideNavRects({
          width: layoutWidth,
          height: layoutHeight,
          holes: [
            ...stars.map((star) => ({
              left: star.x * layoutWidth - 24,
              top: star.y * layoutHeight - 24,
              width: 48,
              height: 48,
            })),
            ...protectedPoints.map((point) => ({
              left: point.x * layoutWidth - 24,
              top: point.y * layoutHeight - 24,
              width: 48,
              height: 48,
            })),
            {
              left: frame.left - 12,
              top: frame.top - 12,
              width: frame.diameter + 24,
              height: frame.diameter + 24,
            },
          ],
        })
      : { previous: [], next: [] };

  return (
    <View style={styles.root} pointerEvents="box-none" testID="living-sky-preview">
      {sideNav.previous.map((rect, rectIndex) => (
        <Pressable
          key={`living-sky-previous-${rectIndex}`}
          accessibilityRole="button"
          accessibilityLabel="Previous Skywrite preview"
          onPress={() => stepManual(-1)}
          testID={rectIndex === 0 ? 'living-sky-preview-previous' : undefined}
          style={[styles.sideTarget, rect, webPanStyle]}
        />
      ))}
      {sideNav.next.map((rect, rectIndex) => (
        <Pressable
          key={`living-sky-next-${rectIndex}`}
          accessibilityRole="button"
          accessibilityLabel="Next Skywrite preview"
          onPress={() => stepManual(1)}
          testID={rectIndex === 0 ? 'living-sky-preview-next' : undefined}
          style={[styles.sideTarget, rect, webPanStyle]}
        />
      ))}
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.circleWrap,
          {
            left: frame.left,
            top: frame.top,
            width: frame.diameter,
            height: frame.diameter,
            borderRadius: frame.diameter / 2,
            opacity,
            borderColor: moment.starColor,
            boxShadow: `0 0 16px ${glow}`,
          },
        ]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${moment.label}`}
          onPress={openMoment}
          onPressIn={() => setHolding(true)}
          onPressOut={() => {
            if (!openedRef.current) setHolding(false);
          }}
          testID="living-sky-preview-circle"
          style={[styles.circle, { borderRadius: frame.diameter / 2 }]}>
          {moment.presentation === 'text' ? (
            <View style={styles.textFill}>
              <Text style={styles.textBody} numberOfLines={5}>
                {moment.text || 'Reflection'}
              </Text>
            </View>
          ) : moment.imageUri ? (
            <Image
              source={{ uri: moment.imageUri }}
              style={styles.image}
              contentFit="cover"
              transition={0}
              accessibilityIgnoresInvertColors
              onError={() => {
                setFailedIds((current) => {
                  const next = new Set(current);
                  next.add(moment.postId);
                  return next;
                });
              }}
            />
          ) : (
            <View style={styles.fallback}>
              <Text style={styles.fallbackMark}>▶</Text>
            </View>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
}

export const LivingSkyPreviewOverlay = memo(LivingSkyPreviewOverlayComponent);

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 30,
  },
  sideTarget: {
    position: 'absolute',
    backgroundColor: 'transparent',
  },
  circleWrap: {
    position: 'absolute',
    borderWidth: 1.5,
    overflow: 'hidden',
    backgroundColor: 'rgba(8, 10, 24, 0.92)',
  },
  circle: {
    flex: 1,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  textFill: {
    flex: 1,
    backgroundColor: 'rgba(36, 22, 68, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBody: {
    fontFamily: Fonts.serif,
    fontSize: 12,
    lineHeight: 16,
    color: '#FFF8F0',
    textAlign: 'center',
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18, 14, 28, 0.94)',
  },
  fallbackMark: {
    color: '#FFD57A',
    fontSize: 18,
  },
});
