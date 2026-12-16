import test from 'node:test';
import assert from 'node:assert/strict';
import assistantRoutes from '../src/routes/assistant.routes.js';
import { ASSISTANT_ENDPOINTS, canUseAssistant, shouldUseChatwoot } from '../../client/src/lib/chatWidgetPolicy.js';

test('admin and technician widgets always use the responsive authenticated drawer', () => {
  for (const role of ['admin', 'technician']) {
    assert.equal(canUseAssistant(role), true);
    assert.equal(shouldUseChatwoot({ configured: true, failed: false, role }), false);
  }
});

test('customer Chatwoot has a built-in fallback and all roles share message endpoints', () => {
  assert.equal(shouldUseChatwoot({ configured: true, failed: false, role: 'customer' }), true);
  assert.equal(shouldUseChatwoot({ configured: true, failed: true, role: 'customer' }), false);
  assert.equal(ASSISTANT_ENDPOINTS.load, '/assistant');
  assert.equal(ASSISTANT_ENDPOINTS.sessions, '/assistant/sessions');
  assert.equal(ASSISTANT_ENDPOINTS.messages, '/assistant/messages');
});

test('role-aware assistant load, session and message routes are registered', () => {
  const registered = assistantRoutes.stack
    .filter((layer) => layer.route)
    .map((layer) => ({ path: layer.route.path, methods: Object.keys(layer.route.methods).sort() }));
  assert.ok(registered.some((route) => route.path === ASSISTANT_ENDPOINTS.load && route.methods.includes('get')));
  assert.ok(registered.some((route) => route.path === ASSISTANT_ENDPOINTS.sessions && route.methods.includes('post')));
  assert.ok(registered.some((route) => route.path === ASSISTANT_ENDPOINTS.messages && route.methods.includes('post')));
});
