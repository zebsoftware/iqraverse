// Stage the fixed, original development fixture only. Never publish questions here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SOURCE_CODE = 'NSCT_ORIGINAL_FIXTURE';
const SOURCE_VERSION = 2;
const PARSER_VERSION = 'nsct-json-v1';
const EXPECTED_COUNTS = {
  NETWORKS_CLOUD: 9, PROGRAMMING: 9, DSA: 9, OS: 4, SE: 9,
  WEB: 9, AI_DATA: 9, CYBER: 4, DATABASES: 9, PROBLEM_SOLVING: 19,
};
const TOPIC_COUNTS = {
  NETWORKS_CLOUD: 10, PROGRAMMING: 16, DSA: 12, OS: 12, SE: 16,
  WEB: 17, AI_DATA: 17, CYBER: 16, DATABASES: 17, PROBLEM_SOLVING: 16,
};
const hash = value => createHash('sha256').update(value).digest('hex');
const normalize = value => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

// Match the original importer's fingerprint so duplicates are detected across batches.
export function fingerprint(row) {
  return hash(JSON.stringify([normalize(row.prompt), row.options.map(normalize).sort()]));
}

export function validateFixtures(rows) {
  assert.ok(Array.isArray(rows) && rows.length === 90, 'Expected 90 new fixtures');
  const counts = Object.fromEntries(Object.keys(EXPECTED_COUNTS).map(key => [key, 0]));
  const ids = new Set();
  const fingerprints = new Set();
  for (const row of rows) {
    assert.ok(row && typeof row === 'object', 'Invalid fixture');
    assert.match(row.recordId, /^ORIG-\d{3}$/);
    const number = Number(row.recordId.slice(5));
    assert.ok(number >= 11 && number <= 100 && !ids.has(row.recordId), 'Invalid or duplicate record ID');
    ids.add(row.recordId);
    assert.ok(Object.hasOwn(EXPECTED_COUNTS, row.section), 'Unknown subject');
    assert.ok(typeof row.topicCode === 'string' && row.topicCode.startsWith(`${row.section}-`), 'Topic mismatch');
    const topicNumber = row.topicCode.slice(row.section.length + 1);
    assert.match(topicNumber, /^\d{2}$/);
    assert.ok(Number(topicNumber) >= 1 && Number(topicNumber) <= TOPIC_COUNTS[row.section], 'Unknown topic');
    assert.ok(['easy', 'medium', 'hard'].includes(row.difficulty), 'Invalid difficulty');
    assert.ok(isText(row.prompt, 12000) && isText(row.explanation, 12000), 'Missing question or explanation');
    assert.ok(Array.isArray(row.options) && row.options.length === 4 && row.options.every(x => isText(x, 3000)), 'Expected four options');
    assert.equal(new Set(row.options.map(normalize)).size, 4, 'Repeated answer options');
    assert.ok(Number.isInteger(row.correctIndex) && row.correctIndex >= 0 && row.correctIndex <= 3, 'Invalid answer key');
    const key = fingerprint(row);
    assert.ok(!fingerprints.has(key), 'Duplicate fixture question');
    fingerprints.add(key);
    counts[row.section]++;
  }
  assert.deepEqual(counts, EXPECTED_COUNTS, 'Unexpected subject distribution');
  return counts;
}

export function readFixtures() {
  const raw = readFileSync(new URL('./fixtures/nsct-original-v2.json', import.meta.url));
  const rows = JSON.parse(raw.toString('utf8'));
  const counts = validateFixtures(rows);
  return { rows, counts, checksum: hash(raw) };
}

function payloadFor(row) {
  return {
    prompt: row.prompt,
    optionsJson: row.options.map((label, index) => ({ id: 'ABCD'[index], label })),
    answerKeyJson: { optionId: 'ABCD'[row.correctIndex] },
    explanation: row.explanation,
    marks: 1,
  };
}

async function stageFixtures(db, Prisma, email, fixture) {
  return db.$transaction(async tx => {
    // Use the same database lock as the existing local import/review scripts.
    await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(37123001)`;
    const admin = await tx.user.findFirst({
      where: {
        email: email.trim().toLowerCase(), status: 'active', emailVerifiedAt: { not: null },
        roles: { some: { revokedAt: null, role: { name: 'admin' } } },
      },
      select: { id: true },
    });
    if (!admin) throw Error('Verified active administrator required');

    // A new source version preserves the checksum and history of the original ten fixtures.
    const sourceKey = { code: SOURCE_CODE, version: SOURCE_VERSION };
    let source = await tx.source.findUnique({ where: { code_version: sourceKey } });
    if (!source) {
      source = await tx.source.create({ data: {
        ...sourceKey, title: 'AI-generated original NSCT development fixtures, expansion v2 (unreviewed)',
        checksum: fixture.checksum, rightsStatus: 'pending',
      } });
    }
    if (source.checksum !== fixture.checksum || !['pending', 'authorized'].includes(source.rightsStatus)) {
      throw Error('Source checksum or rights status differs; no changes made');
    }
    const batchKey = { sourceId: source.id, inputChecksum: fixture.checksum, parserVersion: PARSER_VERSION };
    const existing = await tx.importBatch.findUnique({ where: { sourceId_inputChecksum_parserVersion: batchKey } });
    if (existing) {
      if (existing.status !== 'completed') throw Error('Existing batch is not completed; investigate before retrying');
      return { alreadyImported: true, sourceId: source.id, batchId: existing.id };
    }

    const topics = await tx.topic.findMany({
      where: { chapter: { code: 'TOPICS', subject: { syllabusVersion: {
        edition: 'annexure-a-v1', status: { in: ['draft', 'published'] },
        variant: { code: 'IT_GRADUATES', exam: { code: 'NSCT' } },
      } } } },
      select: { id: true, code: true },
    });
    const topicIds = new Map(topics.map(topic => [topic.code, topic.id]));
    assert.ok(topics.length === 149 && topicIds.size === 149, 'Expected the complete seeded NSCT syllabus');
    for (const row of fixture.rows) assert.ok(topicIds.has(row.topicCode), `Missing topic ${row.topicCode}`);

    // Query sequentially inside the transaction; do not overlap pg client queries.
    const keys = fixture.rows.map(fingerprint);
    const staged = await tx.importStagingRecord.findMany({ where: { fingerprint: { in: keys } }, select: { fingerprint: true } });
    const versions = await tx.questionVersion.findMany({ where: { fingerprint: { in: keys } }, select: { fingerprint: true } });
    const seen = new Set([...staged, ...versions].map(row => row.fingerprint));
    const batch = await tx.importBatch.create({ data: {
      ...batchKey, createdById: admin.id, expectedCount: fixture.rows.length, status: 'processing',
    } });
    const records = fixture.rows.map(row => {
      const key = fingerprint(row);
      const duplicate = seen.has(key);
      seen.add(key);
      return {
        batchId: batch.id, sourceRecordId: row.recordId, sourceSection: row.section,
        topicId: topicIds.get(row.topicCode), difficulty: row.difficulty, fingerprint: key,
        parserOutcome: duplicate ? 'duplicate' : 'valid', reviewStatus: 'quarantined',
        payload: duplicate ? Prisma.DbNull : payloadFor(row),
        issues: duplicate ? ['Exact fingerprint already exists in staging or question bank'] : [],
      };
    });
    await tx.importStagingRecord.createMany({ data: records });
    await tx.importBatch.update({ where: { id: batch.id }, data: { status: 'completed', completedAt: new Date() } });
    return {
      sourceId: source.id, checksum: fixture.checksum, batchId: batch.id,
      staged: records.length, valid: records.filter(row => row.parserOutcome === 'valid').length,
      duplicates: records.filter(row => row.parserOutcome === 'duplicate').length,
      published: 0,
    };
  }, { isolationLevel: 'Serializable', timeout: 60000 });
}

async function main() {
  const [command, email, flag, ...extra] = process.argv.slice(2);
  const fixture = readFixtures();
  if (command === '--check' && !email) {
    console.log(JSON.stringify({ count: fixture.rows.length, counts: fixture.counts, checksum: fixture.checksum }, null, 2));
    return;
  }
  if (command !== '--apply' || !email || flag !== '--confirm-local' || extra.length) {
    throw Error('Usage: --check | --apply <admin-email> --confirm-local');
  }
  await import('dotenv/config');
  const url = process.env.DATABASE_URL;
  if (!url || process.env.NODE_ENV === 'production') throw Error('Local development database required');
  const address = new URL(url);
  if (!['postgres:', 'postgresql:'].includes(address.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(address.hostname) || address.pathname !== '/iqraverse_db') {
    throw Error('Only local iqraverse_db supported');
  }
  const { PrismaClient, Prisma } = await import('@prisma/client');
  const { PrismaPg } = await import('@prisma/adapter-pg');
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    console.log(JSON.stringify(await stageFixtures(db, Prisma, email, fixture), null, 2));
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
