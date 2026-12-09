import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  adoptAutofilledField,
  applyLoginAutofillAttributes,
  ensureAutofillDetectionStyle,
  preservedLoginFieldValue,
} from '@/auth/loginAutofillSync';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { SignUpDayLayout } from '@/constants/signUpDayLayout';
import { SignUpNightLayout } from '@/constants/signUpNightLayout';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useAuthAppearance } from '@/hooks/use-auth-appearance';
import { useThemedStyles } from '@/theme';

const FOCUS_DURATION = 200;

interface AuthTextFieldProps extends TextInputProps {
  icon: 'person' | 'envelope' | 'phone' | 'lock';
  error?: string;
  onToggleSecure?: () => void;
  secureVisible?: boolean;
  showSecureToggle?: boolean;
  accessibilityLabel?: string;
}

export function AuthTextField({
  icon,
  error,
  onToggleSecure,
  secureVisible,
  showSecureToggle = false,
  accessibilityLabel,
  style,
  placeholder,
  onFocus,
  onBlur,
  value,
  onChangeText,
  ...inputProps
}: AuthTextFieldProps) {
  const isLight = useAuthAppearance();
  const day = SignUpDayLayout;
  const night = SignUpNightLayout;
  const [focused, setFocused] = useState(false);
  const [internalSecureVisible, setInternalSecureVisible] = useState(false);
  const focusProgress = useSharedValue(0);
  const fieldRef = useRef<View>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeTextRef = useRef(onChangeText);
  onChangeTextRef.current = onChangeText;
  const isControlledSecure = secureVisible !== undefined;
  const passwordVisible = isControlledSecure ? secureVisible : internalSecureVisible;

  const styles = useThemedStyles(() =>
    StyleSheet.create({
      fieldWrap: {
        gap: 3,
      },
      inputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        overflow: 'hidden',
        borderWidth: isLight ? 1 : night.fieldBorderWidth,
        borderColor: error
          ? '#C24141'
          : isLight
            ? day.navyBorder
            : night.fieldBorder,
        borderRadius: isLight ? day.fieldRadius : night.fieldRadius,
        backgroundColor: isLight ? day.fieldSurface : night.fieldSurface,
        paddingHorizontal: isLight ? day.fieldHorizontalPadding : night.fieldHorizontalPadding,
        minHeight: isLight ? day.fieldMinHeight : night.fieldMinHeight,
        gap: 8,
        ...(isLight
          ? Platform.select({
              ios: {
                shadowColor: '#0A0F2E',
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.02,
                shadowRadius: 4,
              },
              android: { elevation: 1 },
              web: {
                boxShadow: '0 1px 4px rgba(8, 16, 42, 0.03)',
              } as object,
              default: {},
            })
          : Platform.select({
              ios: {
                shadowColor: '#F5E6C8',
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.13,
                shadowRadius: night.fieldGlowRadius,
              },
              android: { elevation: 1 },
              web: {
                boxShadow: `0 0 ${night.fieldGlowRadius}px rgba(245, 230, 200, 0.15), 0 0 1px rgba(212, 175, 55, 0.22)`,
              } as object,
              default: {},
            })),
      },
      inputRowFocused: {
        backgroundColor: isLight ? day.fieldFocusSurface : night.fieldFocusSurface,
        ...(isLight
          ? Platform.select({
              ios: {
                shadowColor: day.goldAccent,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.14,
                shadowRadius: 5,
              },
              android: { elevation: 2 },
              web: {
                boxShadow: '0 0 0 1px rgba(221, 185, 69, 0.2), 0 1px 4px rgba(8, 16, 42, 0.05)',
                transition: 'box-shadow 200ms ease, border-color 200ms ease, background-color 200ms ease',
              } as object,
              default: {},
            })
          : Platform.select({
              ios: {
                shadowColor: '#F5E6C8',
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: 0.18,
                shadowRadius: night.fieldFocusGlowRadius,
              },
              android: { elevation: 2 },
              web: {
                boxShadow: `0 0 ${night.fieldFocusGlowRadius}px rgba(245, 230, 200, 0.2), 0 0 1px rgba(221, 185, 69, 0.3)`,
                transition: 'box-shadow 200ms ease, border-color 200ms ease, background-color 200ms ease',
              } as object,
              default: {},
            })),
      },
      input: {
        flex: 1,
        fontFamily: Fonts.sans,
        fontSize: 15,
        fontWeight: '400',
        color: isLight ? day.navyText : night.fieldInputText,
        paddingVertical: 0,
        minHeight: 20,
        textAlignVertical: 'center',
        backgroundColor: 'transparent',
        ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
        ...(Platform.OS === 'web'
          ? ({
              outlineStyle: 'none',
              WebkitFontSmoothing: 'antialiased',
              MozOsxFontSmoothing: 'grayscale',
            } as object)
          : null),
      },
      iconSlot: {
        width: isLight ? day.fieldIconSlot : night.fieldIconSlot,
        height: isLight ? day.fieldIconSlot : night.fieldIconSlot,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      },
      toggle: {
        width: 44,
        height: 44,
        marginRight: -8,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        flexShrink: 0,
        ...(Platform.OS === 'web' ? ({ touchAction: 'manipulation', cursor: 'pointer' } as object) : null),
      },
      errorSlot: {
        minHeight: 16,
        justifyContent: 'center',
      },
      error: {
        fontFamily: Fonts.sans,
        fontSize: 12,
        lineHeight: 16,
        color: '#C24141',
        paddingHorizontal: Spacing.one,
      },
    }),
  );

  const animatedBorderStyle = useAnimatedStyle(() => {
    if (!isLight || error) {
      return {};
    }

    return {
      borderColor: interpolateColor(
        focusProgress.value,
        [0, 1],
        [day.navyBorder, day.goldAccent],
      ),
    };
  }, [error, isLight, day.navyBorder, day.goldAccent]);

  const animatedBorderStyleNight = useAnimatedStyle(() => {
    if (isLight || error) {
      return {};
    }

    return {
      borderColor: interpolateColor(
        focusProgress.value,
        [0, 1],
        [night.fieldBorder, night.fieldFocusBorder],
      ),
    };
  }, [error, isLight, night.fieldBorder, night.fieldFocusBorder]);

  const handleFocus: TextInputProps['onFocus'] = (event) => {
    setFocused(true);
    if (isLight) {
      focusProgress.value = withTiming(1, { duration: FOCUS_DURATION });
    } else {
      focusProgress.value = withTiming(1, { duration: FOCUS_DURATION });
    }
    onFocus?.(event);
  };

  const handleBlur: TextInputProps['onBlur'] = (event) => {
    setFocused(false);
    if (isLight) {
      focusProgress.value = withTiming(0, { duration: FOCUS_DURATION });
    }
    onBlur?.(event);
  };

  useEffect(() => {
    if (error && isLight) {
      focusProgress.value = withTiming(0, { duration: FOCUS_DURATION });
      setFocused(false);
    }
  }, [error, focusProgress, isLight]);

  const readInput = (): HTMLInputElement | null => {
    if (Platform.OS !== 'web') return null;
    const host = fieldRef.current as unknown as {
      querySelector?: (selector: string) => HTMLInputElement | null;
    } | null;
    return host?.querySelector?.('input') ?? null;
  };

  // Read during render so the next commit writes the autofilled text back
  // instead of clearing it with an empty controlled value.
  const shownValue = preservedLoginFieldValue(value, readInput()?.value);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = readInput();
    if (!node) return;
    applyLoginAutofillAttributes(node, inputProps.autoComplete);
    const next = preservedLoginFieldValue(valueRef.current, node.value);
    if (next !== (valueRef.current ?? '')) onChangeTextRef.current?.(next);
  });

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = readInput();
    if (!node || typeof node.addEventListener !== 'function') return;
    ensureAutofillDetectionStyle();
    applyLoginAutofillAttributes(node, inputProps.autoComplete);
    const sync = () => {
      const currentNode = readInput() ?? node;
      applyLoginAutofillAttributes(currentNode, inputProps.autoComplete);
      const next = adoptAutofilledField(
        valueRef.current ?? '',
        currentNode.value,
        document.activeElement === currentNode,
      );
      if (next !== null) onChangeTextRef.current?.(next);
    };
    const timers: number[] = [];
    const schedule = () => {
      timers.push(window.setTimeout(sync, 0));
    };
    const onFocus = () => {
      [0, 50, 150, 400, 800].forEach((ms) => {
        timers.push(window.setTimeout(sync, ms));
      });
    };
    // WebKit Password AutoFill writes the DOM value without input, change, or
    // animationstart. This check stays on the login field until it unmounts.
    const interval = window.setInterval(sync, 250);
    node.addEventListener('input', schedule);
    node.addEventListener('change', schedule);
    node.addEventListener('animationstart', schedule);
    node.addEventListener('focus', onFocus);
    node.addEventListener('focusout', schedule);
    timers.push(window.setTimeout(sync, 0));
    return () => {
      window.clearInterval(interval);
      timers.forEach((timer) => window.clearTimeout(timer));
      node.removeEventListener('input', schedule);
      node.removeEventListener('change', schedule);
      node.removeEventListener('animationstart', schedule);
      node.removeEventListener('focus', onFocus);
      node.removeEventListener('focusout', schedule);
    };
  }, [inputProps.autoComplete, passwordVisible]);

  const nightIconColor = night.fieldIconColor;
  const dayIconColor = day.goldAccent;

  const inputRow = (
    <>
      <View style={styles.iconSlot}>
        <AuthIcon name={icon} color={isLight ? dayIconColor : nightIconColor} />
      </View>
      <TextInput
        {...inputProps}
        value={shownValue}
        onChangeText={onChangeText}
        accessibilityLabel={accessibilityLabel ?? (typeof placeholder === 'string' ? placeholder : undefined)}
        placeholder={placeholder}
        style={[styles.input, style]}
        placeholderTextColor={isLight ? day.placeholderColor : night.fieldPlaceholder}
        secureTextEntry={showSecureToggle ? !passwordVisible : inputProps.secureTextEntry}
        onFocus={handleFocus}
        onBlur={handleBlur}
      />
      {showSecureToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'}
          hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
          android_ripple={{ color: 'rgba(221, 185, 69, 0.12)' }}
          onPressIn={(event) => {
            const native = event.nativeEvent as { preventDefault?: () => void };
            native.preventDefault?.();
          }}
          onPress={() => {
            if (onToggleSecure) {
              onToggleSecure();
              return;
            }
            setInternalSecureVisible((visible) => !visible);
          }}
          style={({ pressed }) => [styles.toggle, pressed && { opacity: 0.72 }]}>
          <AuthIcon
            name={passwordVisible ? 'eye' : 'eyeSlash'}
            color={isLight ? dayIconColor : nightIconColor}
          />
        </Pressable>
      ) : null}
    </>
  );

  return (
    <View ref={fieldRef} style={styles.fieldWrap}>
      {isLight ? (
        <Animated.View
          style={[
            styles.inputRow,
            focused && !error && styles.inputRowFocused,
            animatedBorderStyle,
          ]}>
          {inputRow}
        </Animated.View>
      ) : (
        <Animated.View
          style={[
            styles.inputRow,
            focused && !error && styles.inputRowFocused,
            animatedBorderStyleNight,
          ]}>
          {inputRow}
        </Animated.View>
      )}
      <View style={styles.errorSlot}>{error ? <Text style={styles.error}>{error}</Text> : null}</View>
    </View>
  );
}
