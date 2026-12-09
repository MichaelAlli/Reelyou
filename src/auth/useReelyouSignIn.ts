import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { ensureAutofillDetectionStyle, nextFieldValueFromDom } from '@/auth/loginAutofillSync';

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

  const valuesRef = useRef(form.values);
  valuesRef.current = form.values;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    ensureAutofillDetectionStyle();
    const sync = () => {
      const email = document.querySelector('input[name="username"], input[autocomplete="username"]');
      const password = document.querySelector(
        'input[name="password"], input[autocomplete="current-password"]',
      );
      const current = valuesRef.current;
      if (email instanceof HTMLInputElement) {
        const next = nextFieldValueFromDom(current.email, email.value);
        if (next !== null) form.updateField('email', next);
      }
      if (password instanceof HTMLInputElement) {
        const next = nextFieldValueFromDom(current.password, password.value);
        if (next !== null) form.updateField('password', next);
      }
    };
    const timers: number[] = [];
    const schedule = () => {
      timers.push(window.setTimeout(sync, 0));
    };
    const onFocusIn = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.name !== 'username' && target.name !== 'password' && target.type !== 'password') {
        return;
      }
      [0, 50, 150, 400, 800].forEach((ms) => {
        timers.push(window.setTimeout(sync, ms));
      });
    };
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    document.addEventListener('animationstart', schedule, true);
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener('input', schedule, true);
      document.removeEventListener('change', schedule, true);
      document.removeEventListener('animationstart', schedule, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }, [form.updateField]);

  const signIn = useCallback(async () => {
    let emailValue = valuesRef.current.email;
    let passwordValue = valuesRef.current.password;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const email = document.querySelector('input[name="username"], input[autocomplete="username"]');
      const password = document.querySelector(
        'input[name="password"], input[autocomplete="current-password"]',
      );
      if (email instanceof HTMLInputElement) {
        const next = nextFieldValueFromDom(emailValue, email.value);
        if (next !== null) {
          emailValue = next;
          form.updateField('email', next);
        }
      }
      if (password instanceof HTMLInputElement) {
        const next = nextFieldValueFromDom(passwordValue, password.value);
        if (next !== null) {
          passwordValue = next;
          form.updateField('password', next);
        }
      }
    }
    form.markTouched('email');
    form.markTouched('password');
    if (!isLogInActionable({ ...valuesRef.current, email: emailValue, password: passwordValue })) {
      return;
    }

    if (!auth.configured) {
      return;
    }
    setAuthError(null);
    form.setSubmitting(true);
    const result = await auth.login({
      email: emailValue.trim(),
      password: passwordValue,
      rememberMe: valuesRef.current.rememberMe,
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
