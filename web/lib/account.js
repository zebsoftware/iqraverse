export function initials(name) {
  return (
    String(name || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => Array.from(part)[0]?.toLocaleUpperCase())
      .join('') || 'IQ'
  );
}
export function roleNames(roles) {
  const labels = { student: 'Student', instructor: 'Teacher', admin: 'Admin' };
  return [...new Set(Array.isArray(roles) ? roles : [])]
    .filter((role) => Object.hasOwn(labels, role))
    .map((role) => labels[role]);
}
