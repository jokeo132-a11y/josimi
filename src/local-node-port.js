'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');

function parseNetstatListeningPids(output, port) {
  const expectedPort = Number(port);
  if (!Number.isSafeInteger(expectedPort) || expectedPort < 1 || expectedPort > 65535) return [];
  const pids = new Set();
  for (const line of String(output ?? '').split(/\r?\n/)) {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 5 || columns[0].toUpperCase() !== 'TCP' || columns[3].toUpperCase() !== 'LISTENING') continue;
    const localAddress = columns[1];
    const separator = localAddress.lastIndexOf(':');
    if (separator < 0 || Number(localAddress.slice(separator + 1)) !== expectedPort) continue;
    const pid = Number(columns[4]);
    if (Number.isSafeInteger(pid) && pid > 0) pids.add(pid);
  }
  return [...pids];
}

function readWindowsTcpListenerPids(port, run = execFileSync) {
  const expectedPort = Number(port);
  if (!Number.isSafeInteger(expectedPort) || expectedPort < 1 || expectedPort > 65535) return [];
  const windowsRoot = process.env.SystemRoot || 'C:\\Windows';
  const netstat = path.join(windowsRoot, 'System32', 'netstat.exe');
  const output = run(netstat, ['-ano', '-p', 'tcp'], {
    encoding: 'utf8',
    timeout: 3_000,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  });
  return parseNetstatListeningPids(output, expectedPort);
}

function isTcpListenerOwnedByPid(port, pid, { platform = process.platform, queryPids = readWindowsTcpListenerPids } = {}) {
  const ownerPid = Number(pid);
  if (platform !== 'win32' || !Number.isSafeInteger(ownerPid) || ownerPid <= 0) return false;
  try {
    const pids = queryPids(port);
    return Array.isArray(pids) && pids.length === 1 && pids[0] === ownerPid;
  } catch (_) {
    return false;
  }
}

module.exports = { parseNetstatListeningPids, readWindowsTcpListenerPids, isTcpListenerOwnedByPid };
