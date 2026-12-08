import test from 'node:test';
import assert from 'node:assert/strict';
import { initials, roleNames } from '../lib/account.js';
test('profile avatar derives initials without inventing a photo', () => {
  assert.equal(initials(' Test Student '), 'TS');
  assert.equal(initials('Ali'), 'A');
  assert.equal(initials(''), 'IQ');
});
test('profile labels only recognized server roles', () => {
  assert.deepEqual(roleNames(['student', 'admin', 'student', 'unknown']), ['Student', 'Admin']);
  assert.deepEqual(roleNames(undefined), []);
});
