import assert from 'node:assert/strict';

import { isLogInActionable, isLogInFormValid } from '@/utils/logInValidation';

assert.equal(isLogInActionable({ email: '', password: '', rememberMe: false }), false);
assert.equal(isLogInActionable({ email: 'not-an-email', password: 'secret', rememberMe: false }), false);
assert.equal(isLogInActionable({ email: 'a@b.co', password: '', rememberMe: false }), false);
assert.equal(isLogInActionable({ email: 'a@b.co', password: 'x', rememberMe: false }), true);
assert.equal(isLogInActionable({ email: '  a@b.co  ', password: 'long-enough', rememberMe: true }), true);
assert.equal(isLogInFormValid({ email: 'a@b.co', password: 'short', rememberMe: false }), false);
assert.equal(isLogInFormValid({ email: 'a@b.co', password: 'long-enough', rememberMe: false }), true);

console.log('logInValidation.test.ts ok');
