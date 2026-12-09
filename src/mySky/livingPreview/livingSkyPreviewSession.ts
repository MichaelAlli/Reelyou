import type { LivingSkyPreviewDrive } from '@/mySky/livingPreview/livingSkyPreviewRotation';

export interface LivingSkyPreviewReturn {
  ownerId: string;
  drive: LivingSkyPreviewDrive;
  index: number;
}

let savedReturn: LivingSkyPreviewReturn | null = null;

/** Remember manual mode only while a full Skywrite is open on top of this sky. */
export function saveLivingSkyPreviewReturn(value: LivingSkyPreviewReturn): void {
  savedReturn = {
    ownerId: value.ownerId,
    drive: value.drive,
    index: Number.isFinite(value.index) ? Math.max(0, Math.trunc(value.index)) : 0,
  };
}

export function takeLivingSkyPreviewReturn(ownerId: string): LivingSkyPreviewReturn | null {
  if (!savedReturn || savedReturn.ownerId !== ownerId) return null;
  const value = savedReturn;
  savedReturn = null;
  return value;
}

export function clearLivingSkyPreviewReturn(ownerId: string): void {
  if (savedReturn?.ownerId === ownerId) savedReturn = null;
}
