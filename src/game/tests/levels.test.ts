import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lossShare } from './simulate';

const ROUNDS = 600;

test('normal bots lose clearly more often than hard ones', () => {
  const share = lossShare('hard', 'normal', 4, ROUNDS);
  assert.ok(share > 0.54, `normal lost ${share}`);
});

test('easy bots lose clearly more often than normal ones', () => {
  const share = lossShare('normal', 'easy', 4, ROUNDS);
  assert.ok(share > 0.64, `easy lost ${share}`);
});
