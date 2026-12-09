/** Visible time for the one preview circle before it moves to the next star. */
export const LIVING_SKY_PREVIEW_INTERVAL_MS = 3000;

/**
 * Timer identity. A new moment object with the same post id must not restart the clock.
 */
export function livingSkyRotationWatchKey(
  activePostId: string | null,
  momentIds: string,
  paused: boolean,
): string {
  return `${paused ? 'paused' : 'run'}\u0001${activePostId ?? ''}\u0001${momentIds}`;
}

export const LIVING_SKY_PREVIEW_FADE_MS = 320;

export function shouldCycleLivingSkyPreviews(
  count: number,
  paused: boolean,
  reducedMotion: boolean,
): boolean {
  return count > 1 && !paused && !reducedMotion;
}

export type LivingSkyPreviewDrive = 'auto' | 'manual';

/** Auto mode is the only mode that arms the four-second timer. */
export function livingSkyRotationEnabled(input: {
  count: number;
  paused: boolean;
  reducedMotion: boolean;
  drive: LivingSkyPreviewDrive;
}): boolean {
  return input.drive === 'auto' && shouldCycleLivingSkyPreviews(input.count, input.paused, input.reducedMotion);
}

export type LivingSkyPreviewStep = 1 | -1;

export function nextLivingSkyPreviewIndex(current: number, count: number): number {
  if (count <= 1) return 0;
  const safe = Number.isFinite(current) ? Math.trunc(current) : 0;
  const normalized = ((safe % count) + count) % count;
  return (normalized + 1) % count;
}

export function previousLivingSkyPreviewIndex(current: number, count: number): number {
  if (count <= 1) return 0;
  const safe = Number.isFinite(current) ? Math.trunc(current) : 0;
  const normalized = ((safe % count) + count) % count;
  return (normalized - 1 + count) % count;
}

export function livingSkyPreviewIndexAfterStep(
  current: number,
  count: number,
  step: LivingSkyPreviewStep,
): number {
  return step < 0
    ? previousLivingSkyPreviewIndex(current, count)
    : nextLivingSkyPreviewIndex(current, count);
}

/** One preview is on screen. The next cannot start until this one has fully faded. */
export type LivingSkyCyclePhase = 'visible' | 'fading-out' | 'hidden' | 'fading-in';

export interface LivingSkyCycleState {
  index: number;
  phase: LivingSkyCyclePhase;
  /** Applied only when a fade-out completes. Automatic rotation uses +1. */
  step: LivingSkyPreviewStep;
}

export function createLivingSkyCycleState(): LivingSkyCycleState {
  return { index: 0, phase: 'visible', step: 1 };
}

export function beginLivingSkyFadeOut(
  state: LivingSkyCycleState,
  step: LivingSkyPreviewStep = 1,
): LivingSkyCycleState {
  if (state.phase !== 'visible') return state;
  return { ...state, phase: 'fading-out', step };
}

/** The current preview is gone. Advance only after that, before any fade-in. */
export function completeLivingSkyFadeOut(
  state: LivingSkyCycleState,
  count: number,
): LivingSkyCycleState {
  if (state.phase !== 'fading-out') return state;
  return {
    index: livingSkyPreviewIndexAfterStep(state.index, count, state.step),
    phase: 'hidden',
    step: 1,
  };
}

/** Fade-in is allowed only from the fully hidden phase. */
export function beginLivingSkyFadeIn(state: LivingSkyCycleState): LivingSkyCycleState {
  if (state.phase !== 'hidden') return state;
  return { ...state, phase: 'fading-in' };
}

export function completeLivingSkyFadeIn(state: LivingSkyCycleState): LivingSkyCycleState {
  if (state.phase !== 'fading-in') return state;
  return { ...state, phase: 'visible', step: 1 };
}

export interface LivingSkyNavRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function navRectsOverlap(a: LivingSkyNavRect, b: LivingSkyNavRect): boolean {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

/** Split a vertical strip so a star or the circular preview keeps its own tap. */
function subtractNavHole(segment: LivingSkyNavRect, hole: LivingSkyNavRect): LivingSkyNavRect[] {
  if (!navRectsOverlap(segment, hole)) return [segment];
  const pieces: LivingSkyNavRect[] = [];
  const holeTop = Math.max(hole.top, segment.top);
  const holeBottom = Math.min(hole.top + hole.height, segment.top + segment.height);
  if (holeTop - segment.top >= 36) {
    pieces.push({ ...segment, height: holeTop - segment.top });
  }
  const bottom = segment.top + segment.height;
  if (bottom - holeBottom >= 36) {
    pieces.push({
      left: segment.left,
      top: holeBottom,
      width: segment.width,
      height: bottom - holeBottom,
    });
  }
  return pieces;
}

/**
 * Invisible previous/next areas on the empty left and right edges.
 * Holes are the star hit targets and the circular preview.
 */
export function livingSkySideNavRects(input: {
  width: number;
  height: number;
  holes: readonly LivingSkyNavRect[];
}): { previous: LivingSkyNavRect[]; next: LivingSkyNavRect[] } {
  if (!(input.width >= 160) || !(input.height >= 120)) {
    return { previous: [], next: [] };
  }
  const edge = Math.round(Math.min(84, Math.max(52, input.width * 0.18)));
  let previous: LivingSkyNavRect[] = [{ left: 0, top: 0, width: edge, height: input.height }];
  let next: LivingSkyNavRect[] = [
    { left: input.width - edge, top: 0, width: edge, height: input.height },
  ];
  for (const hole of input.holes) {
    previous = previous.flatMap((segment) => subtractNavHole(segment, hole));
    next = next.flatMap((segment) => subtractNavHole(segment, hole));
  }
  return { previous, next };
}

/**
 * One interval for the active snapshot. The returned function always clears it.
 */
export function bindLivingSkyPreviewRotation(input: {
  count: number;
  paused: boolean;
  reducedMotion: boolean;
  intervalMs?: number;
  onAdvance: () => void;
  setIntervalFn?: (fn: () => void, ms: number) => number;
  clearIntervalFn?: (id: number) => void;
}): () => void {
  if (!shouldCycleLivingSkyPreviews(input.count, input.paused, input.reducedMotion)) {
    return () => {};
  }
  const setIntervalFn = input.setIntervalFn ?? setInterval;
  const clearIntervalFn = input.clearIntervalFn ?? clearInterval;
  const id = setIntervalFn(input.onAdvance, input.intervalMs ?? LIVING_SKY_PREVIEW_INTERVAL_MS);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    clearIntervalFn(id);
  };
}
