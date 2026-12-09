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
  type ImageStyle,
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
  livingSkyPreviewGesture,
  livingSkyPreviewSafariGuard,
  livingSkyPreviewShouldCancelContextMenu,
  livingSkyPreviewOpenPostId,
  livingSkyPreviewStep,
  livingSkyRestoreGesture,
  livingSkyRotationPausedForMode,
  planLivingSkyPreviewTimer,
} from '@/mySky/livingPreview/livingSkyPreviewController';
import {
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
  const [viewMode, setViewMode] = useState<'living' | 'snapshot'>('living');
  const longPressRef = useRef(false);
  const previewControlRef = useRef<View>(null);
  const safariGuard = livingSkyPreviewSafariGuard();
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
    if (Platform.OS !== 'web') return;
    const node = previewControlRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    const blockMenu = (event: Event) => {
      const target = event.target;
      const inside =
        target instanceof Node &&
        (target === node || node.contains(target));
      if (!livingSkyPreviewShouldCancelContextMenu(inside)) return;
      event.preventDefault();
    };
    node.addEventListener('contextmenu', blockMenu);
    node.querySelectorAll('img').forEach((img) => {
      img.draggable = false;
      img.style.setProperty('-webkit-touch-callout', safariGuard.touchCallout);
      img.style.setProperty('pointer-events', safariGuard.imagePointerEvents);
    });
    return () => node.removeEventListener('contextmenu', blockMenu);
  }, [activePostId, safariGuard.imagePointerEvents, safariGuard.touchCallout, viewMode]);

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
    const ids = previewMediaKey
      ? postsRef.current.map((post) => post.id)
      : [];
    const activeId = activePostId && ids.includes(activePostId) ? activePostId : ids[0];
    const nextId = activeId ? livingSkyPreviewStep(activeId, ids, 1) : null;
    const wanted = new Set([activeId, nextId].filter((id): id is string => Boolean(id)));
    const snapshot = postsRef.current.filter(
      (post) => wanted.has(post.id) && recordNeedsLibraryPreviewResolve(post),
    );
    if (snapshot.length === 0) return;
    void Promise.all(
      snapshot.map(async (post) => {
        try {
          const resolved = await resolveSkywriteLibraryPreviewRecord(post);
          return resolved.record;
        } catch {
          return post;
        }
      }),
    ).then((next) => {
      if (cancelled) return;
      setResolvedById((current) => {
        const merged = { ...current };
        for (const post of next) merged[post.id] = post;
        return merged;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activePostId, previewMediaKey]);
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
  const rotationPaused = livingSkyRotationPausedForMode(
    viewMode,
    paused || holding || !active || !screenFocused || !appActive || !pageVisible || reducedMotion,
  );

  const rotationKey = livingSkyRotationWatchKey(moment?.postId ?? null, momentIds, rotationPaused);
  useEffect(() => {
    const ids = momentIds ? momentIds.split('|') : [];
    const plan = planLivingSkyPreviewTimer({
      previousPlanKey: null,
      activePostId: moment?.postId ?? null,
      momentIds: ids,
      paused: rotationPaused,
    });
    if (plan.action !== 'arm' || !plan.nextPostId) return;
    const nextPostId = plan.nextPostId;
    const timer = setTimeout(() => setActivePostId(nextPostId), LIVING_SKY_PREVIEW_INTERVAL_MS);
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
    setActivePostId(
      livingSkyPreviewStep(
        moment.postId,
        moments.map((item) => item.postId),
        step,
      ),
    );
  };

  if (!moment || layoutWidth <= 0 || layoutHeight <= 0) return null;

  if (viewMode === 'snapshot') {
    return (
      <View
        ref={previewControlRef}
        style={styles.root}
        pointerEvents="box-none"
        testID="living-sky-preview">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Restore Skywrite preview"
          delayLongPress={450}
          hitSlop={14}
          testID="living-sky-preview-restore"
          onPressIn={() => {
            longPressRef.current = false;
          }}
          onLongPress={() => {
            longPressRef.current = true;
            setViewMode(livingSkyRestoreGesture('long-press'));
          }}
          onPress={() => {
            longPressRef.current = false;
          }}
          style={[styles.restore, { bottom: Math.max(12, bottomClearance) }]}>
          <View style={styles.restoreMark} />
        </Pressable>
      </View>
    );
  }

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
    const openPostId = livingSkyPreviewOpenPostId(moment.postId);
    const target = resolveLivingSkyPreviewTarget(openPostId);
    const post = posts.find((entry) => entry.id === target.skywriteId);
    if (!post || post.id !== openPostId) return;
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
    <View
      ref={previewControlRef}
      style={styles.root}
      pointerEvents="box-none"
      testID="living-sky-preview">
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
          delayLongPress={450}
          onPressIn={() => {
            longPressRef.current = false;
            setHolding(true);
          }}
          onLongPress={() => {
            const gesture = livingSkyPreviewGesture({ mode: 'living', gesture: 'long-press' });
            longPressRef.current = true;
            setHolding(false);
            if (!gesture.openPost) setViewMode(gesture.mode);
          }}
          onPress={() => {
            if (longPressRef.current) {
              longPressRef.current = false;
              return;
            }
            const gesture = livingSkyPreviewGesture({ mode: viewMode, gesture: 'tap' });
            if (gesture.openPost) openMoment();
          }}
          onPressOut={() => {
            if (!openedRef.current && !longPressRef.current) setHolding(false);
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
              pointerEvents={safariGuard.imagePointerEvents}
              source={{ uri: moment.imageUri }}
              style={[
                styles.image,
                Platform.OS === 'web'
                  ? ({
                      WebkitTouchCallout: safariGuard.touchCallout,
                      WebkitUserSelect: 'none',
                    } as ImageStyle)
                  : null,
              ]}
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
  restore: {
    position: 'absolute',
    right: 16,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 10, 24, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(232, 200, 114, 0.45)',
  },
  restoreMark: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(232, 200, 114, 0.85)',
  },
});
