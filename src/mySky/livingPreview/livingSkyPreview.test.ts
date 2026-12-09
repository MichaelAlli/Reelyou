import assert from 'node:assert/strict';

import {
  applyLivingSkyFeaturedToggle,
  resolveFeaturedIdsForSky,
} from '@/mySky/livingPreview/livingSkyFeaturedLogic';
import { livingSkyQaPosts } from '@/mySky/livingPreview/livingSkyQaFixtures';
import {
  livingSkyPreviewDiameter,
  placeLivingSkyPreview,
} from '@/mySky/livingPreview/livingSkyPreviewPlacement';
import { buildRemoteAssetPlaceholderUri } from '@/social/sharedMediaConstants';
import { skywriteDeleteSucceeded } from '@/social/skywriteDeleteResult';
import { mergeOwnerSkywritePosts } from '@/skywrite/library/mergeOwnerSkywritePosts';
import {
  beginLivingSkyFadeIn,
  beginLivingSkyFadeOut,
  bindLivingSkyPreviewRotation,
  completeLivingSkyFadeIn,
  completeLivingSkyFadeOut,
  createLivingSkyCycleState,
  livingSkyPreviewIndexAfterStep,
  livingSkyRotationWatchKey,
  livingSkySideNavRects,
  LIVING_SKY_PREVIEW_INTERVAL_MS,
  livingSkyRotationEnabled,
  nextLivingSkyPreviewIndex,
  previousLivingSkyPreviewIndex,
  shouldCycleLivingSkyPreviews,
} from '@/mySky/livingPreview/livingSkyPreviewRotation';
import {
  clearLivingSkyPreviewReturn,
  saveLivingSkyPreviewReturn,
  takeLivingSkyPreviewReturn,
} from '@/mySky/livingPreview/livingSkyPreviewSession';
import { isFrontendFixtureSkywrite } from '@/skywrite/library/frontendFixtureSkywrites';
import {
  livingSkyHighlightWindowId,
  resolveLivingSkyPreviewTarget,
  postsWithResolvedPreviewMedia,
  selectLivingSkyFeaturedMoments,
} from '@/mySky/livingPreview/livingSkyPreviewSelection';
import type {
  LivingSkyPreviewAccess,
  LivingSkyPreviewStarRef,
} from '@/mySky/livingPreview/livingSkyPreviewTypes';
import type { SkywriteRecord } from '@/skywrite/types';

const NOW = Date.parse('2026-11-26T12:00:00.000Z');

function post(partial: Partial<SkywriteRecord> & Pick<SkywriteRecord, 'id'>): SkywriteRecord {
  return {
    text: 'A moment',
    textStyle: 'plain',
    media: { photo: null, video: null, audio: null },
    mediaMode: 'text',
    visibility: 'public',
    mood: null,
    showingUp: null,
    userHashtags: [],
    animateToSky: false,
    allowAIContext: false,
    createdAt: '2026-11-20T12:00:00.000Z',
    authorId: 'owner-a',
    ...partial,
  };
}

function star(sourceId: string, x = 0.5, y = 0.4, color = '#FFD57A'): LivingSkyPreviewStarRef {
  return { id: `star-${sourceId}`, type: 'skywrite', sourceId, x, y, color };
}

const ownerAccess: LivingSkyPreviewAccess = {
  viewerId: 'owner-a',
  viewerFollowsAuthor: true,
  authorFollowsViewer: true,
  viewerBlockedAuthor: false,
};

const visitorAccess: LivingSkyPreviewAccess = {
  viewerId: 'friend-b',
  viewerFollowsAuthor: false,
  authorFollowsViewer: false,
  viewerBlockedAuthor: false,
};

function selectOwner(posts: SkywriteRecord[], manualIds: readonly string[] | null = null) {
  return selectLivingSkyFeaturedMoments({
    stars: posts.map((entry) => star(entry.id)),
    posts,
    skyOwnerId: 'owner-a',
    viewerIsOwner: true,
    access: ownerAccess,
    manualIds,
    nowMs: NOW,
  });
}

const photo = post({
  id: 'photo',
  mediaMode: 'photo',
  text: 'Walk home',
  createdAt: '2026-11-22T12:00:00.000Z',
  media: { photo: { uri: 'https://picsum.photos/seed/reellyou-demo-sky/900/700' }, video: null, audio: null },
});
const video = post({
  id: 'video',
  mediaMode: 'video',
  text: 'Breathing room',
  createdAt: '2026-11-21T12:00:00.000Z',
  media: {
    photo: null,
    video: { uri: 'https://example.com/clip.mp4', thumbnailUri: 'https://example.com/cover.jpg' },
    audio: null,
  },
});
const text = post({
  id: 'text',
  mediaMode: 'text',
  text: 'Choosing patience',
  createdAt: '2026-11-25T12:00:00.000Z',
});

const three = selectOwner([text, photo, video]);
assert.equal(three.mode, 'automatic');
assert.deepEqual(
  three.moments.map((moment) => moment.postId),
  ['text', 'photo', 'video'],
);
assert.equal(three.moments[0]?.starX, 0.5);
assert.equal(three.moments[1]?.presentation, 'photo');
assert.equal(three.moments[1]?.imageUri, 'https://picsum.photos/seed/reellyou-demo-sky/900/700');
assert.equal(three.moments[2]?.presentation, 'video');
assert.equal(three.moments[2]?.imageUri, 'https://example.com/cover.jpg');

const starsBefore = JSON.stringify([star('text'), star('photo'), star('video')]);
selectOwner([text, photo, video]);
assert.equal(JSON.stringify([star('text'), star('photo'), star('video')]), starsBefore);

const one = selectOwner([photo]);
assert.equal(one.moments.length, 1);
assert.equal(shouldCycleLivingSkyPreviews(one.moments.length, false, false), false);

const none = selectOwner([]);
assert.equal(none.moments.length, 0);

const privatePost = post({ id: 'private', visibility: 'private', text: 'Secret' });
const friendsPost = post({
  id: 'friends',
  visibility: 'sky_friends',
  text: 'Friends only',
  createdAt: '2026-11-24T12:00:00.000Z',
});
const other = post({ id: 'other', authorId: 'owner-z', text: 'Not this sky' });
const visitorSelection = selectLivingSkyFeaturedMoments({
  stars: [text, photo, video, privatePost, friendsPost, other].map((entry) => star(entry.id)),
  posts: [text, photo, video, privatePost, friendsPost, other],
  skyOwnerId: 'owner-a',
  viewerIsOwner: false,
  access: visitorAccess,
  manualIds: ['private', 'other', 'photo'],
  nowMs: NOW,
});
assert.deepEqual(
  visitorSelection.moments.map((moment) => moment.postId),
  ['photo'],
);
assert.equal(visitorSelection.moments.some((moment) => moment.postId === 'private'), false);
assert.equal(visitorSelection.moments.some((moment) => moment.postId === 'other'), false);

const mutual = selectLivingSkyFeaturedMoments({
  stars: [friendsPost].map((entry) => star(entry.id)),
  posts: [friendsPost],
  skyOwnerId: 'owner-a',
  viewerIsOwner: false,
  access: { ...visitorAccess, viewerFollowsAuthor: true, authorFollowsViewer: true },
  manualIds: null,
  nowMs: NOW,
});
assert.equal(mutual.moments[0]?.postId, 'friends');

const blocked = selectLivingSkyFeaturedMoments({
  stars: [text].map((entry) => star(entry.id)),
  posts: [text],
  skyOwnerId: 'owner-a',
  viewerIsOwner: false,
  access: { ...visitorAccess, viewerBlockedAuthor: true },
  manualIds: null,
  nowMs: NOW,
});
assert.equal(blocked.moments.length, 0);

const voice = post({
  id: 'voice',
  mediaMode: 'voice',
  text: '',
  media: { photo: null, video: null, audio: { uri: 'https://example.com/a.mp3' } },
});
assert.equal(selectOwner([voice]).moments.length, 0);

const expiredReel = post({
  id: 'expired-reel',
  mediaMode: 'video',
  text: 'Gone',
  createdAt: '2026-10-01T12:00:00.000Z',
  recentVisibleUntilMs: NOW - 1000,
  skyreelActiveUntilMs: NOW - 1000,
  media: { photo: null, video: { uri: 'file://clip.mp4' }, audio: null },
});
assert.equal(selectOwner([expiredReel]).moments.length, 0);

const manual = selectOwner([text, photo, video], ['video', 'photo', 'missing', 'text', 'video']);
assert.equal(manual.mode, 'manual');
assert.deepEqual(
  manual.moments.map((moment) => moment.postId),
  ['video', 'photo', 'text'],
);

const target = resolveLivingSkyPreviewTarget('photo');
assert.equal(target.kind, 'skywrite-detail');
assert.equal(target.skywriteId, 'photo');
assert.notEqual(target.kind, 'skywrite-play');

const limit = applyLivingSkyFeaturedToggle(['a', 'b', 'c'], 'd');
assert.equal(limit.reason, 'limit');
assert.deepEqual(limit.ids, ['a', 'b', 'c']);
const removed = applyLivingSkyFeaturedToggle(['a', 'b', 'c'], 'b');
assert.deepEqual(removed.ids, ['a', 'c']);
assert.equal(
  resolveFeaturedIdsForSky({
    viewerIsOwner: false,
    deviceDraftIds: ['mine'],
    override: undefined,
  }),
  null,
);

assert.equal(shouldCycleLivingSkyPreviews(3, false, false), true);
assert.equal(shouldCycleLivingSkyPreviews(3, true, false), false);
assert.equal(shouldCycleLivingSkyPreviews(3, false, true), false);
assert.equal(nextLivingSkyPreviewIndex(2, 3), 0);
assert.equal(LIVING_SKY_PREVIEW_INTERVAL_MS, 3000);

const cleared: number[] = [];
let timers = 0;
const stop = bindLivingSkyPreviewRotation({
  count: 3,
  paused: false,
  reducedMotion: false,
  onAdvance: () => {},
  setIntervalFn: () => {
    timers += 1;
    return 7;
  },
  clearIntervalFn: (id) => cleared.push(id),
});
assert.equal(timers, 1);
stop();
stop();
assert.deepEqual(cleared, [7]);

const pausedStop = bindLivingSkyPreviewRotation({
  count: 3,
  paused: true,
  reducedMotion: false,
  onAdvance: () => {},
  setIntervalFn: () => {
    timers += 1;
    return 1;
  },
});
pausedStop();
assert.equal(timers, 1);

const phones = [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 393, height: 852 },
  { width: 430, height: 932 },
];

for (const phone of phones) {
  const canvasWidth = phone.width - 16;
  const canvasHeight = Math.min(Math.max(Math.round(phone.height * 0.58), 320), 520);
  const diameter = livingSkyPreviewDiameter(canvasWidth);
  assert.ok(diameter >= 80 && diameter <= 96, `diameter ${diameter} for ${phone.width}`);
  for (const point of [
    { x: 0.04, y: 0.08 },
    { x: 0.96, y: 0.9 },
    { x: 0.5, y: 0.45 },
  ]) {
    const frame = placeLivingSkyPreview({
      starX: point.x,
      starY: point.y,
      width: canvasWidth,
      height: canvasHeight,
      bottomClearance: 12,
    });
    assert.ok(frame, `frame for ${phone.width} at ${point.x},${point.y}`);
    assert.ok(frame.left >= 8);
    assert.ok(frame.top >= 8);
    assert.ok(frame.left + frame.diameter <= canvasWidth - 8);
    assert.ok(frame.top + frame.diameter <= canvasHeight - 12);
    const starX = point.x * canvasWidth;
    const starY = point.y * canvasHeight;
    const centerX = frame.left + frame.diameter / 2;
    const centerY = frame.top + frame.diameter / 2;
    const distance = Math.hypot(centerX - starX, centerY - starY);
    assert.ok(distance > frame.diameter / 2, 'preview must not cover the star center');
  }
}

const qaThree = livingSkyQaPosts('three');
assert.deepEqual(
  qaThree.map((entry) => entry.mediaMode),
  ['text', 'photo', 'video'],
);
const qaVisitor = livingSkyQaPosts('visitor');
assert.equal(qaVisitor.some((entry) => entry.visibility === 'private'), true);
assert.equal(livingSkyQaPosts('none').length, 0);
assert.equal(livingSkyQaPosts('one').length, 1);
assert.equal(livingSkyQaPosts('two').length, 2);

const day = 24 * 60 * 60 * 1000;
const older = [0, 1, 2, 3].map((offset) =>
  post({
    id: `older-${offset}`,
    createdAt: new Date(NOW - (10 + offset) * day).toISOString(),
  }),
);
const windowA = livingSkyHighlightWindowId(NOW);
const windowB = livingSkyHighlightWindowId(NOW + day);
assert.notEqual(windowA, windowB);
const highlightsA = selectOwner(older, null);
const highlightsAAgain = selectLivingSkyFeaturedMoments({
  stars: older.map((entry) => star(entry.id)),
  posts: older,
  skyOwnerId: 'owner-a',
  viewerIsOwner: true,
  access: ownerAccess,
  manualIds: null,
  nowMs: NOW,
});
assert.deepEqual(
  highlightsA.moments.map((moment) => moment.postId),
  highlightsAAgain.moments.map((moment) => moment.postId),
);
assert.equal(highlightsA.moments.length, 4);
assert.equal(highlightsA.moments[0]?.postId, 'older-0');
const highlightsB = selectLivingSkyFeaturedMoments({
  stars: older.map((entry) => star(entry.id)),
  posts: older,
  skyOwnerId: 'owner-a',
  viewerIsOwner: true,
  access: ownerAccess,
  manualIds: null,
  nowMs: NOW + day,
});
assert.deepEqual(
  highlightsA.moments.map((moment) => moment.postId),
  highlightsB.moments.map((moment) => moment.postId),
);
const fresh = post({ id: 'fresh', createdAt: new Date(NOW - 60 * 60 * 1000).toISOString() });
const withFresh = selectLivingSkyFeaturedMoments({
  stars: [fresh, ...older].map((entry) => star(entry.id)),
  posts: [fresh, ...older],
  skyOwnerId: 'owner-a',
  viewerIsOwner: true,
  access: ownerAccess,
  manualIds: null,
  nowMs: NOW,
});
assert.equal(withFresh.moments[0]?.postId, 'fresh');
assert.equal(withFresh.moments.some((moment) => moment.postId === 'fresh'), true);

const manualTwo = selectOwner([text, photo, video], ['photo', 'text']);
assert.equal(manualTwo.mode, 'manual');
assert.deepEqual(
  manualTwo.moments.map((moment) => moment.postId),
  ['photo', 'text'],
);
const manualNone = selectOwner([text, photo, video], []);
assert.equal(manualNone.mode, 'manual');
assert.equal(manualNone.moments.length, 0);
const manualStale = selectOwner([text, photo], ['missing']);
assert.equal(manualStale.mode, 'manual');
assert.equal(manualStale.moments.length, 0);

let cycle = createLivingSkyCycleState();
assert.equal(beginLivingSkyFadeIn(cycle).phase, 'visible');
cycle = beginLivingSkyFadeOut(cycle);
assert.equal(cycle.phase, 'fading-out');
assert.equal(cycle.index, 0);
cycle = completeLivingSkyFadeOut(cycle, 3);
assert.equal(cycle.phase, 'hidden');
assert.equal(cycle.index, 1);
cycle = beginLivingSkyFadeIn(cycle);
assert.equal(cycle.phase, 'fading-in');
assert.equal(cycle.index, 1);
cycle = completeLivingSkyFadeIn(cycle);
assert.equal(cycle.phase, 'visible');
assert.equal(cycle.step, 1);

assert.equal(previousLivingSkyPreviewIndex(0, 3), 2);
assert.equal(livingSkyPreviewIndexAfterStep(2, 3, 1), 0);
assert.equal(nextLivingSkyPreviewIndex(2, 3), 0);
const backward = beginLivingSkyFadeOut(createLivingSkyCycleState(), -1);
assert.equal(backward.step, -1);
assert.equal(completeLivingSkyFadeOut(backward, 3).index, 2);
const stuck = beginLivingSkyFadeOut(backward, 1);
assert.equal(stuck.phase, 'fading-out');
assert.equal(stuck.step, -1);
assert.equal(shouldCycleLivingSkyPreviews(1, false, false), false);

const zones = livingSkySideNavRects({
  width: 390,
  height: 420,
  holes: [{ left: 10, top: 180, width: 70, height: 56 }],
});
assert.ok(zones.previous.length >= 1);
assert.ok(zones.next.length === 1);
assert.ok(
  zones.previous.every((rect) => rect.top + rect.height <= 180 || rect.top >= 236),
  'left tap area must leave the star hole clear',
);
const previewZones = livingSkySideNavRects({
  width: 390,
  height: 420,
  holes: [
    { left: 300, top: 40, width: 96, height: 96 },
  ],
});
assert.ok(
  previewZones.next.every((rect) => rect.top + rect.height <= 40 || rect.top >= 136),
  'right tap area must leave the circular preview clear',
);

let intervals = 0;
const stopRotation = bindLivingSkyPreviewRotation({
  count: 3,
  paused: false,
  reducedMotion: false,
  onAdvance: () => {},
  setIntervalFn: () => {
    intervals += 1;
    return 7;
  },
  clearIntervalFn: () => {
    intervals -= 1;
  },
});
assert.equal(intervals, 1);
stopRotation();
assert.equal(intervals, 0);
assert.equal(LIVING_SKY_PREVIEW_INTERVAL_MS, 3000);
assert.equal(
  livingSkyRotationEnabled({ count: 3, paused: false, reducedMotion: false, drive: 'auto' }),
  true,
);
assert.equal(
  livingSkyRotationEnabled({ count: 3, paused: false, reducedMotion: false, drive: 'manual' }),
  false,
);
assert.equal(
  livingSkyRotationEnabled({ count: 1, paused: false, reducedMotion: false, drive: 'auto' }),
  false,
);

clearLivingSkyPreviewReturn('owner-a');
saveLivingSkyPreviewReturn({ ownerId: 'owner-a', drive: 'manual', index: 2 });
assert.equal(takeLivingSkyPreviewReturn('someone-else'), null);
const kept = takeLivingSkyPreviewReturn('owner-a');
assert.equal(kept?.drive, 'manual');
assert.equal(kept?.index, 2);
assert.equal(takeLivingSkyPreviewReturn('owner-a'), null);

assert.equal(isFrontendFixtureSkywrite({ id: 'legacy-demo-sw-michael-image-lesson' }), true);
assert.equal(isFrontendFixtureSkywrite({ id: 'demo-avery-sw-photo' }), true);
assert.equal(
  isFrontendFixtureSkywrite({
    id: 'real-looking',
    media: {
      photo: { uri: 'https://picsum.photos/seed/reellyou-demo-sky/900/700' },
      video: null,
      audio: null,
    },
  }),
  true,
);
assert.equal(
  isFrontendFixtureSkywrite({
    id: 'owner-post',
    media: {
      photo: { uri: 'https://reellyou-api.onrender.com/v1/media/asset' },
      video: null,
      audio: null,
    },
  }),
  false,
);

const placeholderPhotos = [0, 1, 2].map((index) =>
  post({
    id: `photo-${index}`,
    text: '',
    mediaMode: 'photo',
    createdAt: new Date(NOW - index * 60_000).toISOString(),
    media: {
      photo: { uri: buildRemoteAssetPlaceholderUri(`asset-${index}`) },
      video: null,
      audio: null,
    },
  }),
);
const unresolved = selectOwner(placeholderPhotos);
assert.equal(unresolved.moments.length, 3);
assert.ok(unresolved.moments.every((moment) => moment.presentation === 'photo' && moment.imageUri == null));
const signed = ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg', 'https://cdn.example/c.jpg'];
const resolvedPosts = postsWithResolvedPreviewMedia(
  placeholderPhotos,
  Object.fromEntries(
    placeholderPhotos.map((entry, index) => [
      entry.id,
      {
        ...entry,
        media: {
          ...entry.media,
          photo: { uri: signed[index]! },
        },
      },
    ]),
  ),
);
const resolvedPreview = selectOwner(resolvedPosts);
assert.equal(resolvedPreview.moments.length, 3);
assert.deepEqual(
  resolvedPreview.moments.map((moment) => moment.imageUri),
  signed,
);
assert.ok(
  resolvedPreview.moments.every((moment) => moment.presentation === 'photo'),
  'resolved photos stay photos',
);
assert.ok(
  resolvedPreview.moments.every((moment) => moment.text !== 'Reflection'),
  'photo circles do not use the Reflection label',
);
const starPositions = new Map(resolvedPosts.map((entry, index) => [entry.id, { x: 0.2 + index * 0.2, y: 0.3 }]));
const linked = selectLivingSkyFeaturedMoments({
  stars: resolvedPosts.map((entry) => star(entry.id, starPositions.get(entry.id)!.x, 0.3)),
  posts: resolvedPosts,
  skyOwnerId: 'owner-a',
  viewerIsOwner: true,
  access: ownerAccess,
  manualIds: null,
  nowMs: NOW,
});
for (const moment of linked.moments) {
  assert.equal(moment.postId.startsWith('photo-'), true);
  assert.equal(moment.starX, starPositions.get(moment.postId)?.x);
  assert.equal(moment.imageUri, signed[Number(moment.postId.slice('photo-'.length))]);
}
let activeId = linked.moments[0]!.postId;
const seen = [activeId];
for (let step = 0; step < 3; step += 1) {
  const ids = linked.moments.map((moment) => moment.postId);
  activeId = ids[livingSkyPreviewIndexAfterStep(ids.indexOf(activeId), ids.length, 1)]!;
  seen.push(activeId);
}
assert.equal(new Set(seen.slice(0, 3)).size, 3);
assert.equal(seen[3], seen[0]);
const firstKey = livingSkyRotationWatchKey(linked.moments[0]!.postId, linked.moments.map((moment) => moment.postId).join('|'), false);
const rerenderKey = livingSkyRotationWatchKey(
  linked.moments.map((moment) => ({ ...moment }))[0]!.postId,
  linked.moments.map((moment) => moment.postId).join('|'),
  false,
);
assert.equal(firstKey, rerenderKey);
assert.notEqual(
  livingSkyRotationWatchKey(linked.moments[1]!.postId, linked.moments.map((moment) => moment.postId).join('|'), false),
  firstKey,
);
assert.equal(skywriteDeleteSucceeded(true, true), true);
assert.equal(skywriteDeleteSucceeded(true, false), false);
assert.equal(skywriteDeleteSucceeded(false, true), false);
const remainingAfterDelete = mergeOwnerSkywritePosts(resolvedPosts, resolvedPosts, new Set(['photo-1']));
assert.equal(remainingAfterDelete.some((entry) => entry.id === 'photo-1'), false);
assert.equal(remainingAfterDelete.length, 2);

console.log('livingSkyPreview.test.ts ok');
