import assert from 'node:assert/strict';

import {
  auditSkywritePreviewSurface,
  livingSkyPreviewSafariGuard,
  livingSkyPreviewShouldCancelContextMenu,
  livingSkyPreviewGesture,
  livingSkyPreviewOpenPostId,
  livingSkyPreviewStep,
  livingSkyRestoreGesture,
  livingSkyRotationPausedForMode,
  planLivingSkyPreviewTimer,
} from '@/mySky/livingPreview/livingSkyPreviewController';
import { auditPostStarIds, uniqueSkywritesById } from '@/mySky/skywriteStarIntegrity';
import { LIVING_SKY_PREVIEW_INTERVAL_MS } from '@/mySky/livingPreview/livingSkyPreviewRotation';

const IDS = ['post-a', 'post-b', 'post-c'] as const;

interface Clock {
  now: number;
  activePostId: string;
  paused: boolean;
  planKey: string | null;
  dueAt: number | null;
  nextPostId: string | null;
}

function apply(clock: Clock): void {
  const plan = planLivingSkyPreviewTimer({
    previousPlanKey: clock.planKey,
    activePostId: clock.activePostId,
    momentIds: IDS,
    paused: clock.paused,
  });
  if (plan.action === 'keep') return;
  clock.planKey = plan.planKey;
  if (plan.action === 'arm' && plan.nextPostId) {
    clock.dueAt = clock.now + LIVING_SKY_PREVIEW_INTERVAL_MS;
    clock.nextPostId = plan.nextPostId;
    return;
  }
  clock.dueAt = null;
  clock.nextPostId = null;
}

function advance(clock: Clock, ms: number): void {
  const target = clock.now + ms;
  while (clock.dueAt != null && clock.dueAt <= target) {
    clock.now = clock.dueAt;
    clock.activePostId = clock.nextPostId ?? clock.activePostId;
    clock.planKey = null;
    clock.dueAt = null;
    clock.nextPostId = null;
    apply(clock);
  }
  clock.now = target;
}

assert.equal(LIVING_SKY_PREVIEW_INTERVAL_MS, 3000);

const clock: Clock = {
  now: 0,
  activePostId: IDS[0],
  paused: false,
  planKey: null,
  dueAt: null,
  nextPostId: null,
};
apply(clock);
assert.equal(clock.dueAt, 3000);
assert.equal(clock.nextPostId, 'post-b');
const dueAfterArm = clock.dueAt;
advance(clock, 1000);
apply(clock);
assert.equal(clock.activePostId, 'post-a', 'one second does not advance');
assert.equal(clock.dueAt, dueAfterArm, 'rerender must not restart the 3 second timer');

advance(clock, 2000);
assert.equal(clock.now, 3000);
assert.equal(clock.activePostId, 'post-b');
advance(clock, 3000);
assert.equal(clock.now, 6000);
assert.equal(clock.activePostId, 'post-c');
advance(clock, 3000);
assert.equal(clock.now, 9000);
assert.equal(clock.activePostId, 'post-a');

clock.activePostId = livingSkyPreviewStep(clock.activePostId, IDS, -1);
clock.planKey = null;
apply(clock);
assert.equal(clock.activePostId, 'post-c');
assert.equal(clock.nextPostId, 'post-a');
clock.activePostId = livingSkyPreviewStep(clock.activePostId, IDS, 1);
clock.planKey = null;
apply(clock);
assert.equal(clock.activePostId, 'post-a');

clock.paused = true;
clock.planKey = null;
apply(clock);
assert.equal(clock.dueAt, null);
const heldId = clock.activePostId;
advance(clock, 9000);
assert.equal(clock.activePostId, heldId, 'hold blocks automatic advancement');
clock.paused = false;
clock.planKey = null;
apply(clock);
assert.equal(clock.dueAt, clock.now + 3000);
advance(clock, 3000);
assert.equal(clock.activePostId, 'post-b', 'release resumes on the same circle');

assert.equal(livingSkyPreviewOpenPostId(clock.activePostId), 'post-b');
assert.notEqual(livingSkyPreviewOpenPostId(clock.activePostId), 'post-a');

const surface = auditSkywritePreviewSurface({ regionCount: 3, activePostId: clock.activePostId });
assert.equal(surface.interactiveCircles, 1);
assert.equal(surface.navigationRings, 0);
assert.equal(
  auditSkywritePreviewSurface({ regionCount: 1, activePostId: null }).interactiveCircles,
  0,
);

const minimized = livingSkyPreviewGesture({ mode: 'living', gesture: 'long-press' });
assert.equal(minimized.mode, 'snapshot');
assert.equal(minimized.openPost, false);
const tapped = livingSkyPreviewGesture({ mode: 'living', gesture: 'tap' });
assert.equal(tapped.openPost, true);
assert.equal(tapped.mode, 'living');
assert.equal(livingSkyRestoreGesture('tap'), 'snapshot');
assert.equal(livingSkyRestoreGesture('long-press'), 'living');
assert.equal(livingSkyRotationPausedForMode('snapshot', false), true);
assert.equal(livingSkyRotationPausedForMode('living', false), false);
const heldPost = 'post-b';
assert.equal(livingSkyPreviewOpenPostId(heldPost), heldPost);

const posts = uniqueSkywritesById([{ id: 'p1' }, { id: 'p1' }, { id: 'p2' }]);
const audit = auditPostStarIds(
  posts.map((entry) => entry.id),
  ['p1', 'p2'],
);
assert.deepEqual(audit.missing, []);
assert.deepEqual(audit.duplicate, []);
assert.deepEqual(audit.orphan, []);
assert.equal(audit.postCount, audit.starCount);
const broken = auditPostStarIds(['p1', 'p2'], ['p1', 'p1']);
assert.deepEqual(broken.missing, ['p2']);
assert.deepEqual(broken.duplicate, ['p1']);

const safariGuard = livingSkyPreviewSafariGuard();
assert.equal(safariGuard.imagePointerEvents, 'none');
assert.equal(safariGuard.touchCallout, 'none');
assert.equal(livingSkyPreviewShouldCancelContextMenu(true), true);
assert.equal(livingSkyPreviewShouldCancelContextMenu(false), false);

console.log('livingSkyPreviewController.test.ts ok');
