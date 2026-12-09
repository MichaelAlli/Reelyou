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
import {
  adoptAutofilledField,
  credentialForSubmit,
  ensureAutofillDetectionStyle,
} from '@/auth/loginAutofillSync';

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
  const submittingRef = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    ensureAutofillDetectionStyle();
    const sync = () => {
      const email = document.querySelector('input[name="username"], input[autocomplete="username"]');
      const password = document.querySelector(
        'input[name="password"], input[autocomplete="current-password"], input[type="password"]',
      );
      const current = valuesRef.current;
      if (email instanceof HTMLInputElement) {
        const next = adoptAutofilledField(current.email, email.value, document.activeElement === email);
        if (next !== null) form.updateField('email', next);
      }
      if (password instanceof HTMLInputElement) {
        const next = adoptAutofilledField(
          current.password,
          password.value,
          document.activeElement === password,
        );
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
    // WebKit does not emit input events for Password AutoFill. Checking the
    // login fields while this screen is open is what turns LOG IN gold.
    const interval = window.setInterval(sync, 250);
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    document.addEventListener('animationstart', schedule, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', schedule, true);
    return () => {
      window.clearInterval(interval);
      timers.forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener('input', schedule, true);
      document.removeEventListener('change', schedule, true);
      document.removeEventListener('animationstart', schedule, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', schedule, true);
    };
  }, [form.updateField]);

  const signIn = useCallback(async () => {
    if (submittingRef.current) return;
    let emailValue = valuesRef.current.email;
    let passwordValue = valuesRef.current.password;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const email = document.querySelector('input[name="username"], input[autocomplete="username"]');
      const password = document.querySelector(
        'input[name="password"], input[autocomplete="current-password"], input[type="password"]',
      );
      if (email instanceof HTMLInputElement) {
        emailValue = credentialForSubmit(emailValue, email.value);
      }
      if (password instanceof HTMLInputElement) {
        passwordValue = credentialForSubmit(passwordValue, password.value);
      }
    }
    if (!isLogInActionable({ ...valuesRef.current, email: emailValue, password: passwordValue })) {
      return;
    }
    if (emailValue !== valuesRef.current.email) form.updateField('email', emailValue);
    if (passwordValue !== valuesRef.current.password) form.updateField('password', passwordValue);
    form.markTouched('email');
    form.markTouched('password');

    if (!auth.configured) {
      return;
    }
    submittingRef.current = true;
    setAuthError(null);
    form.setSubmitting(true);
    try {
      const result = await auth.login({
        email: emailValue.trim(),
        password: passwordValue,
        rememberMe: valuesRef.current.rememberMe,
      });
      if (!result.ok) {
        setAuthError(mapAuthErrorToMessage(result.error));
      }
    } finally {
      submittingRef.current = false;
      form.setSubmitting(false);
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
