import {
  adoptAutofilledField,
  credentialForSubmit,
  nextFieldValueFromDom,
  preservedLoginFieldValue,
} from '@/auth/loginAutofillSync';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

assert(nextFieldValueFromDom('', 'owner@reelyou.app') === 'owner@reelyou.app', 'adopts autofill');
assert(nextFieldValueFromDom('owner@reelyou.app', 'owner@reelyou.app') === null, 'ignores same value');
assert(nextFieldValueFromDom('kept', null) === null, 'ignores missing dom');
assert(nextFieldValueFromDom('', '') === null, 'empty dom is not a change');

assert(preservedLoginFieldValue('', 'secret') === 'secret', 'keeps autofill when react is empty');
assert(preservedLoginFieldValue('typed', 'secret') === 'typed', 'keeps a typed react value');
assert(preservedLoginFieldValue('', '') === '', 'empty stays empty');
assert(preservedLoginFieldValue(undefined, null) === '', 'missing values stay empty');

assert(adoptAutofilledField('', 'a@b.co', false) === 'a@b.co', 'adopts unfocused autofill');
assert(adoptAutofilledField('ab', 'a', true) === null, 'does not fight a deletion');
assert(adoptAutofilledField('m', 'me@b.co', true) === 'me@b.co', 'adopts a longer autofill while focused');
assert(adoptAutofilledField('me@b.co', '', false) === null, 'does not clear from an empty dom read');
assert(adoptAutofilledField('me@b.co', 'me@b.co', false) === null, 'same value is not a change');

assert(credentialForSubmit('old', 'filled') === 'filled', 'submit prefers the browser value');
assert(credentialForSubmit('typed', '') === 'typed', 'submit keeps state when the dom is empty');
assert(credentialForSubmit('typed', null) === 'typed', 'submit keeps state when the dom is missing');

console.log('loginAutofillSync.test.ts ok');
