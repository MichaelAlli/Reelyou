import { nextFieldValueFromDom } from '@/auth/loginAutofillSync';

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

assert(nextFieldValueFromDom('', 'owner@reelyou.app') === 'owner@reelyou.app', 'adopts autofill');
assert(nextFieldValueFromDom('owner@reelyou.app', 'owner@reelyou.app') === null, 'ignores same value');
assert(nextFieldValueFromDom('kept', null) === null, 'ignores missing dom');
assert(nextFieldValueFromDom('', '') === null, 'empty dom is not a change');

console.log('loginAutofillSync.test.ts ok');
