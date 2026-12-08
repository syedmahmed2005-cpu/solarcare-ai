// Tests for the assistant's secret check (services/assistant.js): ordinary solar questions must
// reach the assistant, and real secrets (OTP, password, card, account number, CNIC) must be blocked.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'test-secret';
process.env.MONGODB_URI ||= 'mongodb://localhost:27017/solarcare-test';

const { SECRET_VALUE_PATTERN } = await import('../src/services/assistant.js');

const NORMAL_QUESTIONS = [
  'inverter warranty',
  'What is the warranty on my inverter and panels?',
  'How long does the battery last during load shedding?',
  'What is the price of the 5 kW package?',
  'Panels ki cleaning kitne din baad karni chahiye?',
  'Mera inverter error code 03 dikha raha hai',
  'What time does your team come tomorrow?',
  'Is my order SC-2026-0001 scheduled yet?',
  'Which account number should I send the advance payment to?',
  'I forgot my password, how do I reset it?',
  'My password is incorrect on the website',
  'The OTP did not arrive on my phone',
  'Please call me on 0300 1234567 about ticket TK-2026-0011',
  'My system made 420 units last month with 9 panels of 585 watt',
];

const REAL_SECRETS = [
  'my otp is 482913',
  'OTP: 482913',
  'otp 482913',
  'card pin is 4821',
  'cvv = 123',
  'my password is Solar@1234',
  'password: sunshine99',
  'app password is abcd efgh ijkl mnop',
  'my card number is 4111 1111 1111 1111',
  '4111-1111-1111-1111',
  'IBAN PK36SCBL0000001123456702',
  'my account number is 0210-0101234567',
  'a/c no. 01234567890123',
  'my CNIC is 35202-1234567-1',
  'cnic 3520212345671',
];

test('ordinary solar and account questions are not treated as secrets', () => {
  for (const question of NORMAL_QUESTIONS) assert.equal(SECRET_VALUE_PATTERN.test(question), false, question);
});

test('real secrets are still blocked', () => {
  for (const message of REAL_SECRETS) assert.equal(SECRET_VALUE_PATTERN.test(message), true, message);
});
