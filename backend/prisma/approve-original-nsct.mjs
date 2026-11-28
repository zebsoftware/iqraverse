// Batch approval for the exact AI-reviewed original fixtures, LOCAL development only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const SOURCE = 'NSCT_ORIGINAL_FIXTURE';
const REVIEWED = {
  1: 'a24fbb89f3cda97731a5e2484876f447899beebdbab58d02414044f8d4cca6a0',
  2: 'dda0e9dbdd07e041b0caac7cea12baa03fec7904c8b0786b7f80e1f1a87fa8b8',
};
const hash = value => createHash('sha256').update(value).digest('hex');
const normalize = text => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export function readReviewedFixture(version, raw) {
  // Permit Windows line endings, but not any change to reviewed question content.
  assert.equal(hash(raw.toString('utf8').replace(/\r\n/g, '\n')), REVIEWED[version], 'Reviewed fixture changed');
  const rows = JSON.parse(raw);
  assert.equal(rows.length, version === 1 ? 10 : 90);
  return { version, checksum: hash(raw), rows };
}

export function expectedPayload(row) {
  return {
    prompt: row.prompt,
    optionsJson: row.options.map((label, index) => ({ id: 'ABCD'[index], label })),
    answerKeyJson: { optionId: 'ABCD'[row.correctIndex] },
    explanation: row.explanation,
    marks: 1,
  };
}

export function fingerprint(row) {
  return hash(JSON.stringify([normalize(row.prompt), row.options.map(normalize).sort()]));
}

export function checkLocal(url, environment) {
  assert.ok(url && environment !== 'production', 'Local development only');
  const address = new URL(url);
  assert.ok(['postgres:', 'postgresql:'].includes(address.protocol) &&
    ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname) &&
    address.pathname === '/iqraverse_db', 'Expected local iqraverse_db');
}

export function checkRecord(record, row) {
  assert.ok(record && record.parserOutcome === 'valid', `${row.recordId}: missing or invalid staging record`);
  assert.equal(record.sourceRecordId, row.recordId);
  assert.equal(record.topic?.code, row.topicCode, `${row.recordId}: topic mismatch`);
  assert.equal(record.difficulty, row.difficulty);
  assert.ok(isDeepStrictEqual(record.payload, expectedPayload(row)), `${row.recordId}: content mismatch`);
  assert.equal(record.fingerprint, fingerprint(row), `${row.recordId}: fingerprint mismatch`);
  assert.ok(['quarantined', 'pending', 'approved'].includes(record.reviewStatus), `${row.recordId}: review conflict`);
  assert.equal(Boolean(record.questionVersionId), record.reviewStatus === 'approved', `${row.recordId}: inconsistent approval`);
}

async function approve(db, email, fixtures) {
  return db.$transaction(async tx => {
    // One transaction and the existing moderation lock prevent partial approval.
    await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(37123001)`;
    const admin = await tx.user.findFirst({
      where: { email, status: 'active', emailVerifiedAt: { not: null },
        roles: { some: { revokedAt: null, role: { name: 'admin' } } } },
      select: { id: true },
    });
    assert.ok(admin, 'Verified active administrator required');
    const syllabus = await tx.syllabusVersion.findFirst({ where: {
      edition: 'annexure-a-v1', status: { in: ['draft', 'published'] },
      variant: { code: 'IT_GRADUATES', exam: { code: 'NSCT' } },
    } });
    assert.ok(syllabus, 'NSCT syllabus missing');
    const topics = await tx.topic.findMany({ where: { chapter: { subject: { syllabusVersionId: syllabus.id } } } });
    assert.equal(topics.length, 149, 'Unexpected NSCT syllabus');
    const topicIds = new Set(topics.map(topic => topic.id));
    const plans = [];
    const seen = new Set();

    // Validate every row and check duplicates before any write is performed.
    for (const fixture of fixtures) {
      const source = await tx.source.findUnique({ where: { code_version: { code: SOURCE, version: fixture.version } } });
      assert.ok(source && source.checksum === fixture.checksum, `Import matching v${fixture.version} first`);
      assert.ok(['pending', 'authorized'].includes(source.rightsStatus), 'Denied/revoked source cannot be approved');
      if (source.rightsStatus === 'authorized') {
        assert.ok(source.reviewedAt && source.reviewedById && source.rightsEvidence?.trim(), 'Missing existing rights evidence');
      }
      const batches = await tx.importBatch.findMany({ where: { sourceId: source.id, inputChecksum: fixture.checksum, status: 'completed' } });
      assert.equal(batches.length, 1, 'Expected one matching completed batch');
      const records = await tx.importStagingRecord.findMany({ where: { batchId: batches[0].id }, include: { topic: true } });
      assert.equal(records.length, fixture.rows.length, 'Incomplete staging batch');
      const byId = new Map(records.map(record => [record.sourceRecordId, record]));
      for (const row of fixture.rows) {
        const record = byId.get(row.recordId);
        checkRecord(record, row);
        assert.ok(topicIds.has(record.topicId), 'Topic outside NSCT syllabus');
        assert.ok(!seen.has(record.fingerprint), 'Repeated question fingerprint');
        seen.add(record.fingerprint);
        const versions = await tx.questionVersion.findMany({ where: { OR: [
          { fingerprint: record.fingerprint }, { sourceId: source.id, sourceRecordId: row.recordId },
        ] }, include: { question: true, reviews: true } });
        if (record.reviewStatus === 'approved') {
          const old = versions[0];
          assert.ok(source.rightsStatus === 'authorized' && versions.length === 1 && old.id === record.questionVersionId &&
            old.status === 'approved' && old.isCurrent && old.question.topicId === record.topicId && old.question.scope === 'platform' &&
            old.sourceId === source.id && old.sourceRecordId === row.recordId && old.format === 'single_select' &&
            old.difficulty === row.difficulty && old.fingerprint === record.fingerprint &&
            old.prompt === row.prompt && old.explanation === row.explanation && Number(old.marks) === 1 &&
            isDeepStrictEqual(old.optionsJson, record.payload.optionsJson) && isDeepStrictEqual(old.answerKeyJson, record.payload.answerKeyJson) &&
            old.reviews.some(review => review.decision === 'approve'), 'Existing approval mismatch');
        } else {
          assert.equal(versions.length, 0, `${row.recordId}: duplicate question version`);
        }
        plans.push({ source, record, row });
      }
    }
    assert.equal(plans.length, 100);
    const sources = new Map(plans.map(plan => [plan.source.id, plan.source]));
    for (const source of sources.values()) {
      if (source.rightsStatus === 'pending') {
        await tx.source.update({ where: { id: source.id }, data: {
          rightsStatus: 'authorized', reviewedAt: new Date(), reviewedById: admin.id,
          rightsEvidence: 'Local operator explicitly authorized original AI-generated fixtures for development testing only via --confirm-local. Not third-party rights or release clearance.',
        } });
      }
    }
    let newlyApproved = 0;
    for (const { source, record, row } of plans) {
      if (record.reviewStatus === 'approved') continue;
      const question = await tx.question.create({ data: { topicId: record.topicId, scope: 'platform' } });
      const payload = expectedPayload(row);
      const version = await tx.questionVersion.create({ data: {
        ...payload, questionId: question.id, version: 1, sourceId: source.id,
        sourceRecordId: row.recordId, difficulty: row.difficulty, fingerprint: record.fingerprint,
        status: 'approved', isCurrent: true, format: 'single_select', shuffleOptions: false,
      } });
      // Attribute the decision honestly: AI content review accepted by the local operator.
      await tx.moderationReview.create({ data: {
        questionVersionId: version.id, reviewerId: admin.id, decision: 'approve',
        notes: `AI-assisted content review; local operator accepted batch for development only. ${row.recordId}: key ${payload.answerKeyJson.optionId}, ${row.topicCode}. ${row.explanation} No independent expert review or production clearance.`,
      } });
      await tx.importStagingRecord.update({ where: { id: record.id }, data: {
        reviewStatus: 'approved', questionVersionId: version.id,
      } });
      newlyApproved++;
    }
    return { newlyApproved, alreadyApproved: plans.length - newlyApproved, totalApproved: plans.length, localOnly: true };
  }, { isolationLevel: 'Serializable', timeout: 120000 });
}

async function main() {
  const [email, flag, ...extra] = process.argv.slice(2);
  assert.ok(email && flag === '--confirm-local' && !extra.length, 'Usage: node prisma/approve-original-nsct.mjs <admin-email> --confirm-local');
  const fixtures = [1, 2].map(version => readReviewedFixture(version, readFileSync(new URL(`./fixtures/nsct-original-v${version}.json`, import.meta.url))));
  await import('dotenv/config');
  checkLocal(process.env.DATABASE_URL, process.env.NODE_ENV);
  const { PrismaClient } = await import('@prisma/client');
  const { PrismaPg } = await import('@prisma/adapter-pg');
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try { console.log(JSON.stringify(await approve(db, email.trim().toLowerCase(), fixtures), null, 2)); }
  finally { await db.$disconnect(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
