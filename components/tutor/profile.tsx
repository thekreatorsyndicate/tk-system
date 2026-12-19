"use client"
import { useEffect, useState } from "react"
import { useConvexAuth, useMutation } from "convex/react"
import { api } from "../../convex/_generated/api"

export function useTutorProfile(account?: string | null) {
  const { isAuthenticated } = useConvexAuth()
  const provision = useMutation(api.auth.getOrCreateProfile)
  const [result, setResult] = useState<{ account: string; ok: boolean }>()
  useEffect(() => {
    if (!account || !isAuthenticated) return
    let active = true
    provision({}).then(
      (p) => {
        if (active) setResult({ account, ok: !!p })
      },
      () => {
        if (active) setResult({ account, ok: false })
      }
    )
    return () => {
      active = false
    }
  }, [account, isAuthenticated, provision])
  return account && isAuthenticated && result?.account === account
    ? result.ok
    : undefined
}
