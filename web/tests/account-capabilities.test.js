import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../lib/api.js';
import {
  validateCapabilities,
  detectCapabilities,
  unavailableFeature,
  displayNameInput,
  validateUpdatedProfile,
} from '../lib/account-capabilities.js';
const off = {
  catalog: false,
  learning: false,
  practice: false,
  mock: false,
  registration: 'team-only',
};
test('capability flags are explicit and disabled gates are respected', () => {
  assert.deepEqual(validateCapabilities(off), off);
  assert.equal(unavailableFeature(off, 'mocks'), 'mock');
  assert.equal(unavailableFeature(off, 'results'), 'assessment history');
  assert.equal(unavailableFeature(off, 'profile'), null);
  assert.equal(unavailableFeature(null, 'practice'), null);
  assert.throws(() => validateCapabilities({ ...off, mock: 'false' }));
  assert.throws(() => validateCapabilities({ ...off, learning: true }));
  assert.throws(() => validateCapabilities({ ...off, registration: 'unknown' }));
});
test('only missing capability endpoint allows legacy compatibility; transport errors are not treated as availability', async () => {
  assert.deepEqual(await detectCapabilities(async () => off), {
    capabilities: off,
    capabilityState: 'ready',
  });
  assert.deepEqual(
    await detectCapabilities(async () => {
      throw { status: 404 };
    }),
    { capabilities: null, capabilityState: 'legacy' }
  );
  await assert.rejects(
    detectCapabilities(async () => {
      throw new Error('offline');
    })
  );
  await assert.rejects(
    detectCapabilities(async () => {
      throw { status: 503 };
    })
  );
});
test('profile update is limited to valid name and unchanged account identity', () => {
  const old = {
    id: 'id',
    email: 'student@example.invalid',
    displayName: 'Old',
    roles: ['student'],
  };
  const updated = { ...old, displayName: 'New' };
  assert.equal(displayNameInput(' New '), 'New');
  assert.throws(() => displayNameInput(' '));
  assert.throws(() => displayNameInput('x'.repeat(201)));
  assert.equal(validateUpdatedProfile(updated, old, 'New'), updated);
  assert.throws(() => validateUpdatedProfile({ ...updated, roles: ['admin'] }, old, 'New'));
  assert.throws(() =>
    validateUpdatedProfile({ ...updated, email: 'other@example.invalid' }, old, 'New')
  );
});
test('capabilities and profile use authenticated same-origin transport', async () => {
  const original = globalThis.fetch,
    calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, json: async () => ({}) };
  };
  try {
    await api.capabilities('access');
    await api.updateMe('access', 'New Name');
    assert.equal(calls[0].url, '/api/v1/capabilities');
    assert.equal(calls[0].opts.headers.Authorization, 'Bearer access');
    assert.equal(calls[1].url, '/api/v1/me');
    assert.equal(calls[1].opts.method, 'PATCH');
    assert.equal(calls[1].opts.headers['X-IqraVerse-Csrf'], '1');
    assert.deepEqual(JSON.parse(calls[1].opts.body), { displayName: 'New Name' });
    assert.equal(calls[1].opts.cache, 'no-store');
  } finally {
    globalThis.fetch = original;
  }
});

test('Google public registration supports published student capabilities', async () => {
  const config = {
    catalog: true,
    learning: true,
    practice: true,
    mock: true,
    registration: 'google-public',
  };
  assert.deepEqual(validateCapabilities(config), config);
  assert.deepEqual(await detectCapabilities(async () => config), {
    capabilities: config,
    capabilityState: 'ready',
  });
  assert.equal(unavailableFeature(config, 'practice'), null);
});
