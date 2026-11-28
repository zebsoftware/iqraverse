import test from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, readFixtures, validateFixtures } from './stage-original-nsct-v2.mjs';

const { rows } = readFixtures();
// Each test clones the fixture so a mutation cannot affect another test.
const copy = () => structuredClone(rows);

test('90 fixtures match all ten expected subject counts', () => {
  assert.equal(Object.values(validateFixtures(rows)).reduce((a, b) => a + b, 0), 90);
});
test('invalid answer index is rejected', () => {
  const data = copy(); data[0].correctIndex = 4;
  assert.throws(() => validateFixtures(data), /answer key/);
});
test('duplicate record ID is rejected', () => {
  const data = copy(); data[1].recordId = data[0].recordId;
  assert.throws(() => validateFixtures(data), /record ID/);
});
test('unknown topic is rejected', () => {
  const data = copy(); data[0].topicCode = 'NETWORKS_CLOUD-99';
  assert.throws(() => validateFixtures(data), /Unknown topic/);
});
test('duplicate question is rejected even if options are reordered', () => {
  const data = copy(); data[1] = { ...data[0], recordId: data[1].recordId, options: [...data[0].options].reverse() };
  assert.throws(() => validateFixtures(data), /Duplicate fixture/);
});
test('fingerprints ignore case, whitespace and option ordering', () => {
  const row = rows[0];
  assert.equal(fingerprint(row), fingerprint({ ...row, prompt: `  ${row.prompt.toUpperCase()}  `, options: [...row.options].reverse() }));
});
