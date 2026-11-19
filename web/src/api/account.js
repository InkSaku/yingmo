import { api, syncAccountProfile } from './client.js'

export async function requestPasswordReset(email) {
  const { data } = await api.post('/auth/password-reset/request', { email }, { auth: false })
  return data
}

export async function confirmEmailVerification(token) {
  const { data } = await api.post('/auth/email-verification/confirm', { token }, { auth: false })
  // A link may verify a different account from the one signed in in this tab.
  void syncAccountProfile().catch(() => {})
  return data
}

export async function resendVerificationEmail() {
  const { data } = await api.post('/auth/email-verification/resend', {})
  if (data.email_verified) void syncAccountProfile().catch(() => {})
  return data
}
