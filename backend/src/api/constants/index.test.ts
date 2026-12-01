import test from 'node:test';
import assert from 'node:assert/strict';

import { isAdminRequest } from './index.ts';

const userCtx = (type: string) => ({
  state: { user: { id: 1, role: { type } }, auth: { strategy: { name: 'users-permissions' } } },
});

test('super_admin users and API token calls are admin requests', () => {
  assert.equal(isAdminRequest(userCtx('super_admin')), true);
  assert.equal(isAdminRequest({ state: { auth: { strategy: { name: 'content-api-token' } } } }), true);
  assert.equal(isAdminRequest({ state: { auth: { strategy: { name: 'api-token' } } } }), true);
});

test('coworkers and anonymous calls are not', () => {
  assert.equal(isAdminRequest(userCtx('coworker')), false);
  assert.equal(isAdminRequest({ state: { auth: { strategy: { name: 'users-permissions' } } } }), false);
  assert.equal(isAdminRequest({ state: {} }), false);
  assert.equal(isAdminRequest(undefined), false);
});
