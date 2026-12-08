// Interpret only the authenticated server's declared capabilities.
export function validateCapabilities(value) {
  if (
    !value ||
    ['catalog', 'learning', 'practice', 'mock'].some((k) => typeof value[k] !== 'boolean') ||
    !['public', 'team-only', 'review', 'google-public'].includes(value.registration)
  )
    throw Error('Invalid backend capability response.');
  if (!value.catalog && (value.learning || value.practice || value.mock))
    throw Error('Inconsistent backend capability response.');
  return {
    catalog: value.catalog,
    learning: value.learning,
    practice: value.practice,
    mock: value.mock,
    registration: value.registration,
  };
}
// Distinguish a missing capability endpoint from transport and server failures.
export async function detectCapabilities(fetchCapabilities) {
  try {
    return {
      capabilities: validateCapabilities(await fetchCapabilities()),
      capabilityState: 'ready',
    };
  } catch (e) {
    if (e?.status === 404) return { capabilities: null, capabilityState: 'legacy' };
    throw e;
  }
}
export function unavailableFeature(capabilities, part) {
  if (!capabilities) return null;
  const keys = { exams: 'catalog', learn: 'learning', practice: 'practice', mocks: 'mock' };
  if (keys[part] && capabilities[keys[part]] === false) return keys[part];
  if (['results', 'progress'].includes(part) && !capabilities.practice && !capabilities.mock)
    return 'assessment history';
  return null;
}
export function displayNameInput(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 200) throw Error('Enter a name between 1 and 200 characters.');
  return name;
}
// Verify that a profile response preserves the existing account identity and requested name.
export function validateUpdatedProfile(value, previous, requested) {
  if (
    !value ||
    value.id !== previous?.id ||
    value.email !== previous.email ||
    value.displayName !== requested ||
    !Array.isArray(value.roles) ||
    !Array.isArray(previous.roles) ||
    value.roles.length !== previous.roles.length ||
    !value.roles.every((role) => previous.roles.includes(role))
  )
    throw Error('Unexpected profile response. Refresh your account before retrying.');
  return value;
}
