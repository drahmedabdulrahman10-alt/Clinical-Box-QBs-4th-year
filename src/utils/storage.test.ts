import test from 'node:test';
import assert from 'node:assert/strict';
import { getVersionedDataUrl } from './storage.ts';

test('getVersionedDataUrl appends content hash for matching data paths', () => {
  const hashes = {
    'data/subjects.json': 'abc123def0',
    'data/anesthesia.json': '9f8e7d6c5b',
  };

  assert.equal(
    getVersionedDataUrl('data/anesthesia.json', hashes),
    '/data/anesthesia.json?v=9f8e7d6c5b'
  );
  assert.equal(
    getVersionedDataUrl('/data/subjects.json', hashes),
    '/data/subjects.json?v=abc123def0'
  );
});

test('getVersionedDataUrl strips existing query strings before appending hash', () => {
  const hashes = {
    'data/anesthesia.json': '1234567890',
  };

  assert.equal(
    getVersionedDataUrl('/data/anesthesia.json?v=oldhash', hashes),
    '/data/anesthesia.json?v=1234567890'
  );
});

test('getVersionedDataUrl falls back to plain path when hash is missing', () => {
  assert.equal(getVersionedDataUrl('data/unknown.json', {}), '/data/unknown.json');
  assert.equal(getVersionedDataUrl('/data/subjects.json'), '/data/subjects.json');
});
