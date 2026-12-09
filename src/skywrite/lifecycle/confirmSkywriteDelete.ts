import { Alert, Platform } from 'react-native';

import { ProfileSkywritingsCopy } from '@/constants/profileSkywritingsCopy';

/** iPhone Safari does not run React Native's multi-button Alert, so the web path uses confirm. */
export function confirmSkywriteDelete(onConfirm: () => void): void {
  const title = ProfileSkywritingsCopy.deleteConfirmTitle;
  const body = ProfileSkywritingsCopy.deleteConfirmBody;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.confirm(`${title}\n\n${body}`)) onConfirm();
    return;
  }
  Alert.alert(title, body, [
    { text: ProfileSkywritingsCopy.deleteCancel, style: 'cancel' },
    {
      text: ProfileSkywritingsCopy.deleteConfirmAction,
      style: 'destructive',
      onPress: onConfirm,
    },
  ]);
}
