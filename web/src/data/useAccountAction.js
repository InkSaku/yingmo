import { useRef, useState } from 'react'
import { confirmEmailVerification, requestPasswordReset, resendVerificationEmail } from '../api/account.js'
import { confirmPasswordReset, registerAccount } from '../api/client.js'

function useAccountAction(action) {
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  function clear() {
    setError(null)
    setResult(null)
  }

  async function run(...args) {
    if (pending.current) return null
    pending.current = true
    setBusy(true)
    clear()
    try {
      const data = await action(...args)
      setResult(data)
      return data
    } catch (failure) {
      setError(failure)
      return null
    } finally {
      setBusy(false)
      pending.current = false
    }
  }

  return { busy, error, result, run, clear }
}

export function useRegistration() { return useAccountAction(registerAccount) }
export function usePasswordResetRequest() { return useAccountAction(requestPasswordReset) }
export function usePasswordReset() { return useAccountAction(confirmPasswordReset) }
export function useEmailConfirmation() { return useAccountAction(confirmEmailVerification) }
export function useVerificationResend() { return useAccountAction(resendVerificationEmail) }
