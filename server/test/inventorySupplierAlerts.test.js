import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflow = JSON.parse(fs.readFileSync(new URL('../../automation/n8n-workflows/low-stock-alerts.json', import.meta.url), 'utf8'));

test('low stock checks every 15 minutes and consolidates reorder WhatsApps by supplier', () => {
  assert.equal(workflow.settings.timezone, 'Asia/Karachi');
  const trigger = workflow.nodes.find((node) => node.type === 'n8n-nodes-base.scheduleTrigger');
  assert.equal(trigger.parameters.rule.interval[0].expression, '*/15 * * * *');

  const code = workflow.nodes.find((node) => node.name === 'Alert message').parameters.jsCode;
  const list = {
    totalLow: 3,
    admin: { phone: '923001111111' },
    due: [
      { id: '1', name: 'Panel', sku: 'PNL-1', available: 2, unit: 'pcs', lowStockThreshold: 5, reorderQuantity: 20, quantity: 4, reserved: 2, link: '/inventory', supplier: { id: 's1', name: 'Solar Supply', phone: '923002222222' } },
      { id: '2', name: 'Cable', sku: 'CBL-1', available: 10, unit: 'm', lowStockThreshold: 20, reorderQuantity: 100, quantity: 20, reserved: 10, link: '/inventory', supplier: { id: 's1', name: 'Solar Supply', phone: '923002222222' } },
      { id: '3', name: 'Breaker', sku: 'BRK-1', available: 0, unit: 'pcs', lowStockThreshold: 2, reorderQuantity: 5, quantity: 0, reserved: 0, link: '/inventory', supplier: null },
    ],
  };
  const run = new Function('$input', '$', code);
  const output = run(
    { first: () => ({ json: { ids: ['1', '2', '3'] } }) },
    (name) => ({ first: () => ({ json: name === 'Low-stock items' ? list : {} }) }),
  );

  assert.equal(output.length, 2);
  assert.equal(output[0].json.kind, 'admin');
  assert.equal(output[1].json.kind, 'supplier');
  assert.equal(output[1].json.to, '923002222222');
  assert.match(output[1].json.text, /Order: \*20 pcs\*/);
  assert.match(output[1].json.text, /Order: \*100 m\*/);
  assert.doesNotMatch(output[1].json.text, /Breaker/);
});
