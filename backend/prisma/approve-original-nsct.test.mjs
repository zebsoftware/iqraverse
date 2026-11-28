import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readReviewedFixture, expectedPayload, fingerprint, checkRecord, checkLocal } from './approve-original-nsct.mjs';

const raw = version => readFileSync(new URL(`./fixtures/nsct-original-v${version}.json`, import.meta.url));
const fixtures = [1, 2].map(version => readReviewedFixture(version, raw(version)));
const row = fixtures[0].rows[0];
const record = { parserOutcome: 'valid', sourceRecordId: row.recordId, topic: { code: row.topicCode },
  difficulty: row.difficulty, payload: expectedPayload(row), fingerprint: fingerprint(row), reviewStatus: 'pending', questionVersionId: null };

test('exact 100 reviewed fixtures and unique fingerprints', () => {
  const rows = fixtures.flatMap(fixture => fixture.rows);
  assert.equal(rows.length, 100);
  assert.equal(new Set(rows.map(fingerprint)).size, 100);
});
test('modified fixture refused; CRLF permitted', () => {
  assert.throws(() => readReviewedFixture(1, Buffer.concat([raw(1), Buffer.from(' ')])));
  assert.equal(readReviewedFixture(1, Buffer.from(raw(1).toString().replace(/\r?\n/g, '\r\n'))).rows.length, 10);
});
test('exact pending record passes', () => checkRecord(record, row));
test('changed key or topic refused', () => {
  assert.throws(() => checkRecord({ ...record, payload: { ...record.payload, answerKeyJson: { optionId: 'Z' } } }, row));
  assert.throws(() => checkRecord({ ...record, topic: { code: 'WRONG' } }, row));
});
test('duplicate, rejected and inconsistent approval refused', () => {
  for (const change of [{ parserOutcome: 'duplicate' }, { reviewStatus: 'rejected' }, { reviewStatus: 'approved' }]) {
    assert.throws(() => checkRecord({ ...record, ...change }, row));
  }
});
test('only local development DB allowed', () => {
  checkLocal('postgresql://localhost/iqraverse_db', 'development');
  assert.throws(() => checkLocal('postgresql://example.com/iqraverse_db', 'development'));
  assert.throws(() => checkLocal('postgresql://localhost/iqraverse_db', 'production'));
});
