import { cache } from 'react'
import { currentUser, type User } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'

/** The one admin. Must sign in with this Google account. */
const ADMIN_GOOGLE_EMAIL = 'toanandvarghese@gmail.com'

/**
 * True when a verified Google login with the admin email is linked to the user.
 * A typed-in email address alone is not enough.
 */
export function isAdminUser(user: Pick<User, 'externalAccounts'> | null): boolean {
  return !!user?.externalAccounts.some(
    (account) =>
      (account.provider === 'oauth_google' || account.provider === 'google') &&
      account.verification?.status === 'verified' &&
      account.emailAddress.toLowerCase() === ADMIN_GOOGLE_EMAIL
  )
}

/** Clerk ID of the signed-in admin, or null for everyone else */
export const getAdminId = cache(async (): Promise<string | null> => {
  const user = await currentUser()
  return user && isAdminUser(user) ? user.id : null
})

/** Guard for admin pages. Sends everyone else to their dashboard. */
export async function requireAdmin(): Promise<string> {
  const adminId = await getAdminId()
  if (!adminId) redirect('/dashboard/qr-codes')
  return adminId
}

/** Guard for admin API routes. Null means reply 403. */
export async function checkAdminApi(): Promise<string | null> {
  return getAdminId()
}
