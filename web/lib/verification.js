export function verificationToken(value) {
  const token = String(value ?? '').trim();
  if (!/^[a-f0-9]{64}$/i.test(token))
    throw Error('Enter the 64-character verification token from your email.');
  return token;
}
export function verificationMessage(error) {
  if (error?.status === 429) return 'Too many requests. Wait before trying again.';
  if (error?.status === 400 || error?.status === 404)
    return 'Verification could not be completed. Check your token or request a new email.';
  if (error?.status === 403 || error?.status === 503)
    return 'Email verification is currently unavailable. Try again later.';
  return 'The request could not be completed. Try again later.';
}
