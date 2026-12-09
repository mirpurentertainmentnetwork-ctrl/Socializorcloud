import test from 'node:test';
import assert from 'node:assert/strict';
import { getLocalDeviceId, getLocalDeviceName } from '../services/crossDeviceSyncService';

test('getLocalDeviceId returns stable non-empty identifier', () => {
  const id1 = getLocalDeviceId();
  const id2 = getLocalDeviceId();
  assert.ok(id1.startsWith('dev_'));
  assert.equal(id1, id2);
});

test('getLocalDeviceName returns descriptive device name', () => {
  const name = getLocalDeviceName();
  assert.ok(typeof name === 'string' && name.length > 0);
});
