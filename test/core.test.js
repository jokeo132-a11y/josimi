'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  atomicToXmr,
  xmrToAtomic,
  MAX_ATOMIC,
  isValidMoneroTxHash,
  normalizeWalletIndex,
  normalizeWalletLabel,
  normalizeTransactionNote,
  validateWalletPassword,
  isRelayAttemptInProgress,
  waitForPromiseOrTimeout,
  isMoneroKeysFile,
  isAllowedNodeRedirect,
  canAppendResponseBytes,
  normalizeNodeSyncMetrics,
  fallbackNodeSyncStatus
} = require('../src/core');

test('XMR amount conversion preserves atomic-unit precision', () => {
  assert.equal(xmrToAtomic('1.000000000001'), 1000000000001n);
  assert.equal(xmrToAtomic('0.25'), 250000000000n);
  assert.equal(atomicToXmr(1000000000001n), '1.000000000001');
  assert.equal(atomicToXmr(0n), '0.0');
});

test('XMR amount parsing rejects invalid and over-precision values', () => {
  for (const value of ['', '-1', '1e-3', '1.0000000000001', '.5', '1.']) {
    assert.throws(() => xmrToAtomic(value), { message: 'XMR 금액 형식이 올바르지 않습니다.' });
  }
});

test('XMR conversion rejects negative and uint64-overflow values', () => {
  assert.equal(xmrToAtomic('18446744.073709551615'), MAX_ATOMIC);
  assert.throws(() => xmrToAtomic('18446744.073709551616'), RangeError);
  assert.throws(() => atomicToXmr(-1n), RangeError);
  assert.throws(() => atomicToXmr(MAX_ATOMIC + 1n), RangeError);
});

test('core exports no josimi service-fee calculator', () => {
  assert.equal('calculateServiceFee' in require('../src/core'), false);
});
test('Monero transaction hashes must be exactly 64 hexadecimal characters', () => {
  assert.equal(isValidMoneroTxHash('a'.repeat(64)), true);
  assert.equal(isValidMoneroTxHash('F'.repeat(64)), true);
  for (const value of ['a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), '', null, 42]) assert.equal(isValidMoneroTxHash(value), false);
});

test('remote node redirects cannot downgrade protocol or change origin', () => {
  assert.equal(isAllowedNodeRedirect('https://node.example/rpc', 'https://node.example/rpc2'), true);
  assert.equal(isAllowedNodeRedirect('https://node.example/rpc', 'http://node.example/rpc'), false);
  assert.equal(isAllowedNodeRedirect('https://node.example/rpc', 'https://other.example/rpc'), false);
  assert.equal(isAllowedNodeRedirect('http://127.0.0.1:18081/json_rpc', 'http://localhost:18081/json_rpc'), false);
  assert.equal(isAllowedNodeRedirect('not a url', 'https://node.example/'), false);
});

test('node RPC response byte accounting enforces a hard size limit', () => {
  assert.equal(canAppendResponseBytes(0, 512, 1024), true);
  assert.equal(canAppendResponseBytes(512, 512, 1024), true);
  assert.equal(canAppendResponseBytes(512, 513, 1024), false);
  assert.equal(canAppendResponseBytes(-1, 1, 1024), false);
  assert.equal(canAppendResponseBytes(0, Number.MAX_SAFE_INTEGER + 1, 1024), false);
});

test('node sync progress reuses the last valid target when daemon target height is unknown or briefly behind', () => {
  assert.deepEqual(normalizeNodeSyncMetrics(200, 1000), { height: 200, targetHeight: 1000, progress: 20 });
  assert.deepEqual(normalizeNodeSyncMetrics(210, 0, 1000, false), { height: 210, targetHeight: 1000, progress: 21 });
  assert.deepEqual(normalizeNodeSyncMetrics(211, 205, 1000, false), { height: 211, targetHeight: 1000, progress: 21 });
  assert.deepEqual(normalizeNodeSyncMetrics(1000, 0, 1000, true), { height: 1000, targetHeight: 1000, progress: 100 });
});

test('unknown initial node target is indeterminate and transient RPC failures retain known progress', () => {
  const unknown = normalizeNodeSyncMetrics(120, 0);
  assert.deepEqual(unknown, { height: 120, targetHeight: 0, progress: null });
  const node = 'http://127.0.0.1:18081';
  assert.deepEqual(fallbackNodeSyncStatus('local', node, { ...unknown, peers: 0 }), {
    mode: 'local', node, state: 'stopped', synchronized: null,
    height: 120, targetHeight: 0, progress: null, peers: 0, stale: true
  });
  assert.deepEqual(fallbackNodeSyncStatus('local', node, { height: 210, targetHeight: 1000, progress: 21, peers: 4 }), {
    mode: 'local', node, state: 'stopped', synchronized: null,
    height: 210, targetHeight: 1000, progress: 21, peers: 4, stale: true
  });
  assert.throws(() => normalizeNodeSyncMetrics(-1, 100), RangeError);
  assert.throws(() => normalizeNodeSyncMetrics(1, NaN), RangeError);
});

test('wallet indices must be non-negative safe integers', () => {
  assert.equal(normalizeWalletIndex(0), 0);
  assert.equal(normalizeWalletIndex('12', '계정 인덱스'), 12);
  for (const value of [-1, 1.5, NaN, Infinity, 'not-an-index', '', null, undefined]) assert.throws(() => normalizeWalletIndex(value));
});

test('wallet labels and transaction notes are trimmed and bounded', () => {
  assert.equal(normalizeWalletLabel('  Savings  '), 'Savings');
  assert.equal(normalizeWalletLabel(undefined), '');
  assert.equal(normalizeTransactionNote('  monthly rent  '), 'monthly rent');
  assert.throws(() => normalizeWalletLabel('x'.repeat(81)), RangeError);
  assert.throws(() => normalizeTransactionNote('x'.repeat(501)), RangeError);
  assert.throws(() => normalizeWalletLabel({}), TypeError);
});

test('new wallet passwords require 8 characters while existing wallets accept their original password', () => {
  assert.equal(validateWalletPassword('long-pass'), 'long-pass');
  assert.throws(() => validateWalletPassword('short'), /8자 이상/);
  assert.equal(validateWalletPassword('old', 0), 'old');
  assert.equal(validateWalletPassword('', 0), '');
  assert.throws(() => validateWalletPassword(null, 0), /비밀번호 형식/);
});

test('a relay retry is blocked while the previous relay attempt is still in flight', () => {
  assert.equal(isRelayAttemptInProgress('relaying', false), true);
  assert.equal(isRelayAttemptInProgress('relay-unknown', true), true);
  assert.equal(isRelayAttemptInProgress('relay-unknown', false), false);
  assert.equal(isRelayAttemptInProgress('ready', false), false);
});

test('promise waits are bounded and treat resolved or rejected work as settled', async () => {
  assert.equal(await waitForPromiseOrTimeout(Promise.resolve(), 100), true);
  assert.equal(await waitForPromiseOrTimeout(Promise.reject(new Error('expected')), 100), true);
  assert.equal(await waitForPromiseOrTimeout(new Promise(() => {}), 5), false);
  await assert.rejects(waitForPromiseOrTimeout(Promise.resolve(), -1), RangeError);
});

test('opening an existing wallet accepts only a .keys file', () => {
  assert.equal(isMoneroKeysFile('C:\\Wallets\\Savings.keys'), true);
  assert.equal(isMoneroKeysFile('/home/user/Wallet.keys'), true);
  assert.equal(isMoneroKeysFile('Wallet'), false);
  assert.equal(isMoneroKeysFile('Wallet.address.txt'), false);
  assert.equal(isMoneroKeysFile(null), false);
});
