import { isReelyouAuthConfigured } from '@/auth/reellyouAuthConfig';
import { isExploreDemoContentEnabled } from '@/config/betaReleaseFlags';

declare const __DEV__: boolean | undefined;

/**
 * Explicit opt-in demo fixtures (Michael, seeded skywrites, legacy demo, etc.).
 * Default OFF — set EXPO_PUBLIC_ENABLE_DEMO_MODE=1 in local .env to enable in __DEV__ only.
 */
export function isExplicitDevDemoModeEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_ENABLE_DEMO_MODE === '1';
}

/** True when the app runs without server auth (no API URL / auth disabled). Not the Beta path. */
export function isOfflineAuthDisabledBuild(): boolean {
  return !isReelyouAuthConfigured();
}

/** Beta/production path uses real server auth — no mock Michael identity. */
export function isRealAuthBetaPath(): boolean {
  return isReelyouAuthConfigured();
}

/**
 * Sample members and their posts stay available for offline QA and explicit demo mode.
 * A configured auth build (local beta and production) does not present them as real people.
 */
export function areSyntheticMemberFixturesEnabled(): boolean {
  if (isExplicitDevDemoModeEnabled() || isExploreDemoContentEnabled()) return true;
  return !isRealAuthBetaPath();
}
