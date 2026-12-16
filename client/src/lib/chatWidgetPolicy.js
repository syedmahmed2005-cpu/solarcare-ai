// Pure widget routing rules, kept separate so role behavior can be tested without a browser.
export const ASSISTANT_ENDPOINTS = Object.freeze({
  load: '/assistant',
  identity: '/assistant/chatwoot-identity',
  sessions: '/assistant/sessions',
  messages: '/assistant/messages',
});

export const canUseAssistant = (role) => ['customer', 'technician', 'admin'].includes(role);

// Operational staff always use the authenticated SolarCare drawer. Only visitors and
// customers may use Chatwoot, with the component's timeout/error fallback.
export const shouldUseChatwoot = ({ configured, failed, role }) =>
  Boolean(configured && !failed && (!role || role === 'customer'));
