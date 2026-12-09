/** Adopt a browser-filled value only when it differs from React state. Never logs the value. */
export function nextFieldValueFromDom(
  current: string,
  domValue: string | null | undefined,
): string | null {
  if (typeof domValue !== 'string') return null;
  if (domValue === current) return null;
  return domValue;
}

/**
 * Keep a controlled input from erasing Safari AutoFill.
 * React only overwrites the field when its own state is still empty and the DOM already has text.
 */
export function preservedLoginFieldValue(
  current: string | undefined,
  domValue: string | null | undefined,
): string {
  const state = current ?? '';
  if (state.length > 0) return state;
  if (typeof domValue !== 'string' || domValue.length === 0) return state;
  return domValue;
}

/**
 * Copy an autofilled DOM value into React.
 * An empty DOM read must not wipe a value the user already typed.
 * While the field is focused, a shorter DOM value is a deletion and is left to the input event.
 */
export function adoptAutofilledField(
  current: string,
  domValue: string | null | undefined,
  focused: boolean,
): string | null {
  if (typeof domValue !== 'string' || domValue.length === 0) return null;
  if (domValue === current) return null;
  if (focused && domValue.length < current.length) return null;
  return domValue;
}

/** At submit time the browser field is the source of truth when it actually contains text. */
export function credentialForSubmit(
  current: string,
  domValue: string | null | undefined,
): string {
  if (typeof domValue === 'string' && domValue.length > 0) return domValue;
  return current;
}

export function applyLoginAutofillAttributes(
  node: HTMLInputElement,
  autoComplete: string | undefined,
): void {
  if (autoComplete === 'username' || autoComplete === 'email') {
    node.name = 'username';
    node.setAttribute('autocomplete', 'username');
  }
  if (
    autoComplete === 'current-password' ||
    autoComplete === 'password' ||
    node.type === 'password'
  ) {
    node.name = 'password';
    node.setAttribute('autocomplete', 'current-password');
  }
}

/** Invisible animation so WebKit autofill emits animationstart. Does not change appearance. */
export function ensureAutofillDetectionStyle(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('reelyou-autofill-detect')) return;
  const style = document.createElement('style');
  style.id = 'reelyou-autofill-detect';
  style.textContent =
    '@keyframes reelyou-autofill-start{from{opacity:1}to{opacity:1}}' +
    'input:-webkit-autofill{animation-name:reelyou-autofill-start;animation-duration:1ms}';
  document.head.appendChild(style);
}
