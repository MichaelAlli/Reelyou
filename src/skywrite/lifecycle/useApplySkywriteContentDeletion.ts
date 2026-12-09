import { useCallback } from 'react';
import { Alert } from 'react-native';

import { useOnboarding } from '@/onboarding';
import { deleteSkywriteOnServer } from '@/social/sharedSkywriteApi';
import { useSkywriteLibrary } from '@/skywrite/library/SkywriteLibraryProvider';
import type { SkywriteRecord } from '@/skywrite/types';

/**
 * Owner deletion goes through the backend first.
 * The local copy is removed only after the server accepts it.
 */
export function useApplySkywriteContentDeletion() {
  const { deleteSkywriteContent } = useSkywriteLibrary();
  const { removeSkywriteById } = useOnboarding();

  return useCallback(
    async (post: SkywriteRecord & { authorId: string }) => {
      if (!post.id || !post.authorId) {
        Alert.alert(
          'Could not delete',
          'This Skywrite could not be matched to your account, so it was kept.',
        );
        return false;
      }
      const removed = await deleteSkywriteOnServer(post.id);
      if (!removed) {
        Alert.alert(
          'Could not delete',
          'This Skywrite is still saved. Check your connection and try again.',
        );
        return false;
      }
      deleteSkywriteContent(post);
      removeSkywriteById(post.id);
      return true;
    },
    [deleteSkywriteContent, removeSkywriteById],
  );
}
