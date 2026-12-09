/** Adopt a browser-filled value only when it differs from React state. Never logs the value. */
export function nextFieldValueFromDom(
  current: string,
  domValue: string | null | undefined,
): string | null {
  if (typeof domValue !== 'string') return null;
  if (domValue === current) return null;
  return domValue;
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
