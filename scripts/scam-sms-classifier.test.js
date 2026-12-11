import assert from 'node:assert/strict';
import test from 'node:test';
import { classifySms, isHighRiskScore } from './scam-sms-classifier.js';

test('a score displayed as 100% meets the high-risk threshold', () => {
  assert.equal(isHighRiskScore(0.995), true);
  assert.equal(isHighRiskScore(0.9949), false);
});

test('flags a UPI PIN-to-receive scam-like message', () => {
  const result = classifySms('Scan this QR code and enter your UPI PIN to receive cashback.');

  assert.equal(result.supported, true);
  assert.equal(result.flagged, true);
  assert.ok(result.score >= result.threshold);
});

test('does not flag an ordinary bank credit alert', () => {
  const result = classifySms('Your account is credited with INR 1,500. Never share your OTP or PIN.');

  assert.equal(result.supported, true);
  assert.equal(result.flagged, false);
  assert.ok(result.score < result.threshold);
});

test('does not score text written in an unsupported script', () => {
  const result = classifySms('మీ ఖాతా వివరాలను తనిఖీ చేయండి');

  assert.equal(result.supported, false);
  assert.equal(result.score, null);
});
