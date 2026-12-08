const uuid = (v) =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function recoveryMetadata(data) {
  if (data?.attempt === null) return null;
  const a = data?.attempt;
  if (
    !a ||
    !uuid(a.attemptId) ||
    !['active', 'submitted', 'expired'].includes(a.status) ||
    a.action !== 'finalize_saved_answers' ||
    !Number.isFinite(Date.parse(a.deadlineAt)) ||
    !Number.isFinite(Date.parse(a.serverTime))
  )
    throw Error('Invalid recovery information.');
  return a;
}
export function recoveryResult(data, id) {
  const r = data?.result;
  if (
    data?.recovery !== 'finalized' ||
    !r ||
    r.attemptId !== id ||
    r.mode !== 'mock' ||
    !uuid(r.variantId) ||
    !uuid(r.syllabusVersionId) ||
    !uuid(r.blueprintId) ||
    !Number.isFinite(Date.parse(r.submittedAt)) ||
    !Array.isArray(r.review) ||
    !Number.isFinite(r.earnedMarks) ||
    !Number.isFinite(r.availableMarks) ||
    r.earnedMarks < 0 ||
    r.earnedMarks > r.availableMarks ||
    r.availableMarks <= 0
  )
    throw Error('Invalid recovered result. Check your previous examination again.');
  return r;
}
export function recoveryError(e) {
  if (e?.status === 401)
    return 'Password or session could not be verified. Check your password or sign in again.';
  if (e?.status === 403 || e?.status === 404 || e?.status === 503)
    return 'Recovery is unavailable on this connection. Use the original session or contact support.';
  if (e?.status === 429) return 'Too many requests. Try again later.';
  if (e?.status === 409)
    return 'Another examination is active. Contact support if you cannot open it.';
  return 'Recovery could not be completed. Check your previous examination again.';
}
