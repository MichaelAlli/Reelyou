import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { mapAuthErrorToMessage } from '@/auth/authErrorMessages';
import { resolvePostLoginRoute } from '@/auth/resolvePostLoginRoute';
import { resolveServerOnboardingCompleteForRouting } from '@/auth/resolveServerOnboardingComplete';
import { useReelyouAuth } from '@/auth/ReelyouAuthProvider';
import { loadRememberMePreference } from '@/auth/reellyouAuthPersistence';
import { useLogInForm } from '@/hooks/use-log-in-form';
import { useOnboarding } from '@/onboarding';
import { useQaPreviewMode } from '@/qa/QaPreviewContext';
import { isLogInActionable } from '@/utils/logInValidation';

export function useReelyouSignIn() {
  const router = useRouter();
  const auth = useReelyouAuth();
  const { state: onboardingState, userSessionHydrated, persistedOnboardingComplete } =
    useOnboarding();
  const qaPreview = useQaPreviewMode();
  const form = useLogInForm();
  const [authError, setAuthError] = useState<string | null>(null);
  const [restoringSession, setRestoringSession] = useState(auth.configured && !auth.ready);

  useEffect(() => {
    if (!auth.configured) {
      setRestoringSession(false);
      return;
    }
    if (auth.ready) {
      setRestoringSession(false);
      if (auth.isAuthenticated && userSessionHydrated && !qaPreview.active) {
        const serverComplete = resolveServerOnboardingCompleteForRouting(
          auth.user?.onboardingComplete,
          persistedOnboardingComplete,
        );
        const route = resolvePostLoginRoute(onboardingState, serverComplete, {
          userSessionHydrated,
          authReady: auth.ready,
          isAuthenticated: auth.isAuthenticated,
        });
        if (route) router.replace(route as never);
      }
      return;
    }
    setRestoringSession(true);
  }, [
    auth.configured,
    auth.isAuthenticated,
    auth.ready,
    auth.user?.onboardingComplete,
    persistedOnboardingComplete,
    onboardingState,
    router,
    userSessionHydrated,
    qaPreview.active,
  ]);

  useEffect(() => {
    void loadRememberMePreference().then((remember) => {
      if (remember) form.updateField('rememberMe', true);
    });
  }, [form.updateField]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const sync = () => {
      const email = document.querySelector('input[type="email"]');
      const password =
        document.querySelector('input[type="password"]') ??
        document.querySelector('input[autocomplete="current-password"]');
      if (email instanceof HTMLInputElement && email.value !== form.values.email) {
        form.updateField('email', email.value);
      }
      if (password instanceof HTMLInputElement && password.value !== form.values.password) {
        form.updateField('password', password.value);
      }
    };
    const schedule = () => {
      window.setTimeout(sync, 0);
    };
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    const timer = window.setTimeout(sync, 300);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('input', schedule, true);
      document.removeEventListener('change', schedule, true);
    };
  }, [form.updateField, form.values.email, form.values.password]);

  const signIn = useCallback(async () => {
    form.markTouched('email');
    form.markTouched('password');
    if (!isLogInActionable(form.values)) return;

    if (!auth.configured) {
      return;
    }
    setAuthError(null);
    form.setSubmitting(true);
    const result = await auth.login({
      email: form.values.email.trim(),
      password: form.values.password,
      rememberMe: form.values.rememberMe,
    });
    form.setSubmitting(false);
    if (!result.ok) {
      setAuthError(mapAuthErrorToMessage(result.error));
    }
  }, [auth, form]);

  const goToForgotPassword = useCallback(() => {
    router.push('/forgot-password' as never);
  }, [router]);

  return {
    ...form,
    authError,
    signIn,
    goToForgotPassword,
    restoringSession,
    authConfigured: auth.configured,
  };
}
