import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const workflow = JSON.parse(fs.readFileSync(new URL('../../automation/n8n-workflows/technician-morning-schedule.json', import.meta.url), 'utf8'));

test('technicians receive their daily WhatsApp schedule at 04:59 Pakistan time', () => {
  assert.equal(workflow.settings.timezone, 'Asia/Karachi');
  const trigger = workflow.nodes.find((node) => node.type === 'n8n-nodes-base.scheduleTrigger');
  assert.equal(trigger.name, 'Every day 04:59 (PKT)');
  assert.equal(trigger.parameters.rule.interval[0].expression, '59 4 * * *');

  const messageNode = workflow.nodes.find((node) => node.name === 'One message per technician');
  assert.match(messageNode.parameters.jsCode, /tech\.phone/);
  assert.match(messageNode.parameters.jsCode, /j\.time/);
  assert.match(messageNode.parameters.jsCode, /j\.address/);
  assert.doesNotMatch(messageNode.parameters.jsCode, /mapUrl|jobLink/); // no links in WhatsApp messages
});
