import {
  livingSkyPreviewIndexAfterStep,
  livingSkyRotationWatchKey,
  type LivingSkyPreviewStep,
} from '@/mySky/livingPreview/livingSkyPreviewRotation';

export interface LivingSkyPreviewTimerPlan {
  planKey: string;
  action: 'keep' | 'idle' | 'arm';
  nextPostId: string | null;
}

/** One timer decision. The same plan key must not arm a second clock. */
export function planLivingSkyPreviewTimer(input: {
  previousPlanKey: string | null;
  activePostId: string | null;
  momentIds: readonly string[];
  paused: boolean;
}): LivingSkyPreviewTimerPlan {
  const planKey = livingSkyRotationWatchKey(
    input.activePostId,
    input.momentIds.join('|'),
    input.paused,
  );
  if (input.previousPlanKey === planKey) {
    return { planKey, action: 'keep', nextPostId: null };
  }
  if (input.paused || !input.activePostId || input.momentIds.length < 2) {
    return { planKey, action: 'idle', nextPostId: null };
  }
  const index = Math.max(0, input.momentIds.indexOf(input.activePostId));
  const nextPostId =
    input.momentIds[livingSkyPreviewIndexAfterStep(index, input.momentIds.length, 1)] ??
    input.activePostId;
  return { planKey, action: 'arm', nextPostId };
}

export function livingSkyPreviewStep(
  activePostId: string,
  momentIds: readonly string[],
  step: LivingSkyPreviewStep,
): string {
  if (momentIds.length < 2) return activePostId;
  const index = Math.max(0, momentIds.indexOf(activePostId));
  return (
    momentIds[livingSkyPreviewIndexAfterStep(index, momentIds.length, step)] ?? activePostId
  );
}

/** Circle tap opens this id and no other post. */
export function livingSkyPreviewOpenPostId(activePostId: string): string {
  return activePostId;
}

export type LivingSkyViewMode = 'living' | 'snapshot';

/** Long press minimizes. A normal tap still opens the post. */
export function livingSkyPreviewGesture(input: {
  mode: LivingSkyViewMode;
  gesture: 'tap' | 'long-press';
}): { mode: LivingSkyViewMode; openPost: boolean } {
  if (input.mode === 'living' && input.gesture === 'long-press') {
    return { mode: 'snapshot', openPost: false };
  }
  if (input.mode === 'living' && input.gesture === 'tap') {
    return { mode: 'living', openPost: true };
  }
  return { mode: input.mode, openPost: false };
}

/** Only a long press restores the circular preview. A tap does not. */
export function livingSkyRestoreGesture(gesture: 'tap' | 'long-press'): LivingSkyViewMode {
  return gesture === 'long-press' ? 'living' : 'snapshot';
}

/**
 * The preview photo must not be the touch target.
 * iPhone Safari opens its image menu when the hold lands on the img.
 */
export function livingSkyPreviewSafariGuard(): {
  imagePointerEvents: 'none';
  touchCallout: 'none';
} {
  return { imagePointerEvents: 'none', touchCallout: 'none' };
}

/** Cancel the browser image menu only while the hold is inside the preview controls. */
export function livingSkyPreviewShouldCancelContextMenu(insidePreviewControl: boolean): boolean {
  return insidePreviewControl;
}

export function livingSkyRotationPausedForMode(
  mode: LivingSkyViewMode,
  otherwisePaused: boolean,
): boolean {
  return mode === 'snapshot' || otherwisePaused;
}

export function skywriteRegionPreviewPolicy(regionIndex: number): {
  mountPreview: boolean;
  suppressFocusRing: boolean;
  disableFocusBecauseRegion: boolean;
} {
  return {
    mountPreview: regionIndex === 0,
    suppressFocusRing: regionIndex === 0,
    disableFocusBecauseRegion: regionIndex !== 0,
  };
}

/** The spatial-focus ring is a second circle. Skywrite preview mode does not draw it. */
export function spatialFocusNavigationRingCount(input: {
  disabled: boolean;
  suppressChrome: boolean;
}): number {
  if (input.disabled || input.suppressChrome) return 0;
  return 1;
}

export function auditSkywritePreviewSurface(input: {
  regionCount: number;
  activePostId: string | null;
}): { interactiveCircles: number; navigationRings: number } {
  let interactiveCircles = 0;
  let navigationRings = 0;
  for (let index = 0; index < input.regionCount; index += 1) {
    const policy = skywriteRegionPreviewPolicy(index);
    if (policy.mountPreview && input.activePostId) interactiveCircles += 1;
    navigationRings += spatialFocusNavigationRingCount({
      disabled: policy.disableFocusBecauseRegion,
      suppressChrome: policy.suppressFocusRing,
    });
  }
  return { interactiveCircles, navigationRings };
}
