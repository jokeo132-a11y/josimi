'use strict';

const ATOMIC_PER_XMR = 1000000000000n;
const MAX_ATOMIC = 18446744073709551615n;
const MAX_WALLET_LABEL_LENGTH = 80;
const MAX_TRANSACTION_NOTE_LENGTH = 500;

function atomicToXmr(value) {
  const atomic = BigInt(value);
  if (atomic < 0n || atomic > MAX_ATOMIC) throw new RangeError('원자 단위 금액 범위를 벗어났습니다.');
  const whole = atomic / ATOMIC_PER_XMR;
  const fraction = (atomic % ATOMIC_PER_XMR).toString().padStart(12, '0').replace(/0+$/, '').padEnd(1, '0');
  return `${whole}.${fraction}`;
}

function xmrToAtomic(value) {
  const normalized = String(value ?? '').trim();
  if (normalized.length > 32 || !/^\d+(\.\d{1,12})?$/.test(normalized)) throw new Error('XMR 금액 형식이 올바르지 않습니다.');
  const [whole, fraction = ''] = normalized.split('.');
  const atomic = BigInt(whole) * ATOMIC_PER_XMR + BigInt((fraction + '000000000000').slice(0, 12));
  if (atomic > MAX_ATOMIC) throw new RangeError('XMR 금액이 너무 큽니다.');
  return atomic;
}

function isValidMoneroTxHash(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
}

function normalizeWalletIndex(value, field = '지갑 인덱스') {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) throw new RangeError(`${field}는 0 이상의 정수여야 합니다.`);
  const index = Number(value);
  if (!Number.isSafeInteger(index) || index < 0) throw new RangeError(`${field}는 0 이상의 정수여야 합니다.`);
  return index;
}

function normalizeWalletLabel(value, field = '라벨') {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new TypeError(`${field} 형식이 올바르지 않습니다.`);
  const label = value.trim();
  if (label.length > MAX_WALLET_LABEL_LENGTH) throw new RangeError(`${field}은 ${MAX_WALLET_LABEL_LENGTH}자 이하여야 합니다.`);
  return label;
}

function normalizeTransactionNote(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new TypeError('거래 메모 형식이 올바르지 않습니다.');
  const note = value.trim();
  if (note.length > MAX_TRANSACTION_NOTE_LENGTH) throw new RangeError(`거래 메모는 ${MAX_TRANSACTION_NOTE_LENGTH}자 이하여야 합니다.`);
  return note;
}

function validateWalletPassword(password, minimumLength = 8) {
  if (typeof password !== 'string' || !Number.isSafeInteger(minimumLength) || minimumLength < 0 || password.length < minimumLength) {
    throw new Error(minimumLength === 0 ? '비밀번호 형식이 올바르지 않습니다.' : `비밀번호는 ${minimumLength}자 이상이어야 합니다.`);
  }
  return password;
}

function isRelayAttemptInProgress(state, relayInProgress) {
  return state === 'relaying' || relayInProgress === true;
}

function waitForPromiseOrTimeout(promise, timeoutMs) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0) return Promise.reject(new RangeError('대기 시간은 0 이상의 정수여야 합니다.'));
  let timer;
  return Promise.race([
    Promise.resolve(promise).then(() => true, () => true),
    new Promise((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); })
  ]).finally(() => clearTimeout(timer));
}

function isMoneroKeysFile(filePath) {
  return typeof filePath === 'string' && filePath.toLowerCase().endsWith('.keys');
}

function isAllowedNodeRedirect(fromUrl, toUrl) {
  try {
    const from = new URL(fromUrl);
    const to = new URL(toUrl);
    return from.protocol === to.protocol && from.origin === to.origin && !to.username && !to.password;
  } catch (_) {
    return false;
  }
}

function canAppendResponseBytes(currentBytes, incomingBytes, maxBytes) {
  return Number.isSafeInteger(currentBytes) && currentBytes >= 0
    && Number.isSafeInteger(incomingBytes) && incomingBytes >= 0
    && Number.isSafeInteger(maxBytes) && maxBytes > 0
    && currentBytes <= maxBytes && incomingBytes <= maxBytes - currentBytes;
}
function normalizeNodeSyncMetrics(heightValue, targetHeightValue, previousTargetHeight = 0, synchronized = null) {
  const height = Number(heightValue);
  const reportedTargetHeight = Number(targetHeightValue);
  if (!Number.isSafeInteger(height) || height < 0 || !Number.isSafeInteger(reportedTargetHeight) || reportedTargetHeight < 0) {
    throw new RangeError('노드 높이 응답 형식이 올바르지 않습니다.');
  }
  const previousTarget = Number(previousTargetHeight);
  let targetHeight = reportedTargetHeight;
  if (synchronized === true) {
    targetHeight = reportedTargetHeight >= height && reportedTargetHeight > 0 ? reportedTargetHeight : height;
  } else if (reportedTargetHeight === 0 || reportedTargetHeight < height) {
    targetHeight = Number.isSafeInteger(previousTarget) && previousTarget > 0 && previousTarget >= height ? previousTarget : 0;
  }
  const progress = targetHeight > 0 ? Math.min(100, Math.floor((height / targetHeight) * 100)) : null;
  return { height, targetHeight, progress };
}
function fallbackNodeSyncStatus(mode, node, previous) {
  return {
    mode,
    node,
    state: mode === 'local' ? 'stopped' : 'offline',
    synchronized: null,
    height: previous?.height ?? 0,
    targetHeight: previous?.targetHeight ?? 0,
    progress: previous?.progress ?? null,
    peers: previous?.peers ?? 0,
    stale: Boolean(previous)
  };
}
module.exports = {
  ATOMIC_PER_XMR,
  MAX_ATOMIC,
  MAX_WALLET_LABEL_LENGTH,
  MAX_TRANSACTION_NOTE_LENGTH,
  atomicToXmr,
  xmrToAtomic,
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
};
