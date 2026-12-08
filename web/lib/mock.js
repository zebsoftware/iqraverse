// Browser presentation helpers; none of these authorize or finalize an exam.
export const mockKey = (userId) => `iqraverse-mock:${userId}`;
export function readMock(userId) {
  try {
    return JSON.parse(sessionStorage.getItem(mockKey(userId)) || 'null');
  } catch {
    return null;
  }
}
export function eligibleBlueprints(list, variant) {
  if (!Array.isArray(list)) throw Error('Invalid blueprint response.');
  return list.filter(
    (b) =>
      b?.id &&
      b.syllabusVersionId === variant?.activeSyllabusId &&
      b.integrityPolicy?.required === true &&
      Number.isInteger(b.integrityPolicy.violationLimit) &&
      b.integrityPolicy.violationLimit > 0 &&
      Number.isInteger(b.integrityPolicy.graceSeconds) &&
      b.integrityPolicy.graceSeconds >= 0 &&
      Number.isInteger(b.durationSeconds) &&
      b.durationSeconds > 0 &&
      Array.isArray(b.sections) &&
      b.sections.length > 0 &&
      b.sections.every(
        (s) =>
          Number.isInteger(s.quota) &&
          s.quota > 0 &&
          Array.isArray(s.formats) &&
          s.formats.includes('single_select')
      )
  );
}
export const questionCount = (b) => b.sections.reduce((n, s) => n + s.quota, 0);
// Derive a display countdown from server timestamps and a monotonic browser clock.
export function clockSnapshot(a, now) {
  const server = Date.parse(a.serverTime),
    deadline = Date.parse(a.deadlineAt);
  if (!Number.isFinite(server) || !Number.isFinite(deadline)) throw Error('Server clock missing.');
  return { remaining: Math.max(0, deadline - server), now };
}
export const secondsLeft = (clock, now) =>
  Math.max(0, Math.ceil((clock.remaining - Math.max(0, now - clock.now)) / 1000));
export const timerLabel = (s) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
// One report per continuous excursion; use monotonic time, including delayed background timers.
export function excursionTracker(graceMs, newId) {
  let since = null,
    reported = false;
  return (away, now) => {
    let event = null;
    if (away && since === null) {
      since = now;
      reported = false;
    }
    if (since !== null && !reported && now - since >= graceMs) {
      reported = true;
      event = newId();
    }
    if (!away) {
      since = null;
      reported = false;
    }
    return event;
  };
}
// Reject mock responses that do not match the selected published exam and blueprint.
export function validateMock(a, variant, blueprintId) {
  if (
    !a?.id ||
    a.mode !== 'mock' ||
    a.variantId !== variant?.id ||
    a.syllabusVersionId !== variant?.activeSyllabusId ||
    a.blueprintId !== blueprintId ||
    !['active', 'submitted', 'expired'].includes(a.status) ||
    !Array.isArray(a.items) ||
    !a.items.length ||
    !Array.isArray(a.savedAnswers) ||
    a.integrity?.policy?.required !== true ||
    !Number.isInteger(a.integrity.policy.graceSeconds) ||
    a.integrity.policy.graceSeconds < 0 ||
    !Number.isInteger(a.integrity.policy.violationLimit) ||
    a.integrity.policy.violationLimit < 1 ||
    !Number.isInteger(a.integrity.countedViolations) ||
    a.integrity.countedViolations < 0
  )
    throw Error('Invalid secure attempt response.');
  return a;
}
