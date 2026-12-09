import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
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
  livingSkyPreviewIndexAfterStep,
  livingSkyRotationWatchKey,
  livingSkySideNavRects,
  LIVING_SKY_PREVIEW_INTERVAL_MS,
  type LivingSkyPreviewStep,
} from '@/mySky/livingPreview/livingSkyPreviewRotation';
import {
  postsWithResolvedPreviewMedia,
  resolveLivingSkyPreviewTarget,
  selectLivingSkyFeaturedMoments,
} from '@/mySky/livingPreview/livingSkyPreviewSelection';
import { resolveSkywriteLibraryPreviewRecord } from '@/social/resolveSkywriteRemoteMedia';
import { recordNeedsLibraryPreviewResolve } from '@/social/resolveSkywriteRemoteMedia';
import type { LivingSkyPreviewMoment, LivingSkyPreviewStarRef } from '@/mySky/livingPreview/livingSkyPreviewTypes';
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
  protectedPoints?: readonly { x: number; y: number }[];
  bottomClearance?: number;
  active?: boolean;
  paused?: boolean;
  featuredIdsOverride?: readonly string[] | null;
}

function momentAt(moments: readonly LivingSkyPreviewMoment[], activePostId: string | null) {
  if (moments.length === 0) return null;
  return moments.find((item) => item.postId === activePostId) ?? moments[0];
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
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [resolvedById, setResolvedById] = useState<Readonly<Record<string, SkywriteRecord>>>({});
  const openedRef = useRef(false);
  const postsRef = useRef(posts);
  postsRef.current = posts;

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
    const ids = new Set<string>();
    for (const post of posts) {
      if (library.isContentDeleted(post.id) || library.isArchived(post.id)) ids.add(post.id);
      if (isModerationContentSuppressedSync('skywrite', post.id)) ids.add(post.id);
    }
    return ids;
  }, [library, posts]);

  const manualIds = useMemo(() => {
    if (featuredIdsOverride === null) return null;
    if (featuredIdsOverride) return featuredIdsOverride;
    if (viewerIsOwner && highlightPreference.mode === 'manual') return highlightPreference.ids;
    return null;
  }, [featuredIdsOverride, highlightPreference.ids, highlightPreference.mode, viewerIsOwner]);

  const postClockKey = posts.map((post) => `${post.id}:${post.createdAt ?? ''}`).join('|');
  const previewMediaKey = posts
    .map(
      (post) =>
        `${post.id}:${post.media.photo?.uri ?? ''}:${post.media.photo?.remoteAssetId ?? ''}:${post.media.video?.thumbnailUri ?? ''}:${post.media.video?.remoteAssetId ?? ''}`,
    )
    .join('|');

  useEffect(() => {
    let cancelled = false;
    const snapshot = postsRef.current;
    void Promise.all(
      snapshot.map(async (post) => {
        if (!recordNeedsLibraryPreviewResolve(post)) return post;
        try {
          const resolved = await resolveSkywriteLibraryPreviewRecord(post);
          return resolved.record;
        } catch {
          return post;
        }
      }),
    ).then((next) => {
      if (cancelled) return;
      setResolvedById(Object.fromEntries(next.map((post) => [post.id, post])));
    });
    return () => {
      cancelled = true;
    };
  }, [previewMediaKey]);
  const [highlightNowMs, setHighlightNowMs] = useState(() => Date.now());
  useEffect(() => {
    setHighlightNowMs(Date.now());
  }, [postClockKey]);

  const previewPosts = useMemo(
    () => postsWithResolvedPreviewMedia(posts, resolvedById),
    [posts, resolvedById],
  );

  const selection = useMemo(
    () =>
      selectLivingSkyFeaturedMoments({
        stars,
        posts: previewPosts,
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
      previewPosts,
      skyFollowGraph,
      stars,
      highlightNowMs,
      unavailableIds,
      viewerId,
      viewerIsOwner,
    ],
  );

  const moments = selection.moments;
  const moment = momentAt(moments, activePostId);
  const momentIds = moments.map((item) => item.postId).join('|');
  const reducedMotion =
    systemReducedMotion || preferences.accessibilityPreferences.preferReducedMotion;
  const rotationPaused =
    paused || holding || !active || !screenFocused || !appActive || !pageVisible || reducedMotion;

  const rotationKey = livingSkyRotationWatchKey(moment?.postId ?? null, momentIds, rotationPaused);
  useEffect(() => {
    const [runState, currentId, idsJoined] = rotationKey.split('\u0001');
    const ids = idsJoined ? idsJoined.split('|') : [];
    if (runState !== 'run' || !currentId || ids.length < 2) return;
    const timer = setTimeout(() => {
      const index = Math.max(0, ids.indexOf(currentId));
      setActivePostId(ids[livingSkyPreviewIndexAfterStep(index, ids.length, 1)] ?? currentId);
    }, LIVING_SKY_PREVIEW_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [rotationKey]);

  useEffect(() => {
    if (!active) return;
    setHolding(false);
  }, [active]);

  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      openedRef.current = false;
      setHolding(false);
      return () => setScreenFocused(false);
    }, []),
  );

  const stepManual = (step: LivingSkyPreviewStep) => {
    if (!moment || moments.length < 2) return;
    const ids = moments.map((item) => item.postId);
    const index = Math.max(0, ids.indexOf(moment.postId));
    setActivePostId(ids[livingSkyPreviewIndexAfterStep(index, ids.length, step)]);
  };

  if (!moment || layoutWidth <= 0 || layoutHeight <= 0) return null;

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
      <View
        pointerEvents="box-none"
        testID="living-sky-preview-circle"
        style={[
          styles.circleWrap,
          {
            left: frame.left,
            top: frame.top,
            width: frame.diameter,
            height: frame.diameter,
            borderRadius: frame.diameter / 2,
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
          style={[styles.circle, { borderRadius: frame.diameter / 2 }]}>
          {moment.presentation === 'text' ? (
            <View style={styles.textFill}>
              <Text style={styles.textBody} numberOfLines={5}>
                {moment.text}
              </Text>
            </View>
          ) : moment.imageUri ? (
            <Image
              key={`${moment.postId}:${moment.imageUri}`}
              source={{ uri: moment.imageUri }}
              style={styles.image}
              contentFit="cover"
              transition={0}
              accessibilityIgnoresInvertColors
            />
          ) : null}
        </Pressable>
      </View>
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
