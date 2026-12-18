import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createServerClient } from '@/lib/supabase/server'
import { ensureUserExists } from '@/lib/supabase/ensure-user'
import {
  createOrGetStripeCustomer,
  hasLiveSubscription,
} from '@/lib/stripe/billing'
import { getFirstChargeTime } from '@/lib/billing/free-months'
import { getStripe } from '@/lib/stripe/client'
import { getCheckoutLineItems } from '@/lib/stripe/pricing'

// Cold start + several Stripe calls
export const maxDuration = 30

/**
 * POST /api/billing/setup
 * Creates a Stripe Checkout session and returns { url }.
 */
export async function POST() {
  const { userId: clerkId } = await auth()
  if (!clerkId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const userId = await ensureUserExists()
  if (!userId) {
    return NextResponse.json({ error: 'Failed to sync user' }, { status: 500 })
  }

  const { data: user } = await createServerClient()
    .from('users')
    .select('id, email, free_until, signup_price_id')
    .eq('id', userId)
    .single()
  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

  try {
    const customerId = await createOrGetStripeCustomer(user.id, user.email)

    // A second subscription would charge the customer twice for each scan
    if (await hasLiveSubscription(customerId)) {
      return NextResponse.json(
        { error: 'You already have a subscription. Reload this page to manage it.' },
        { status: 409 }
      )
    }

    const session = await getStripe().checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: await getCheckoutLineItems(user),
      success_url: `${appUrl}/dashboard/billing?billing=success`,
      cancel_url: `${appUrl}/dashboard/billing?billing=canceled`,
      subscription_data: {
        metadata: { supabase_user_id: user.id, app: 'elendil' },
        // Free months left: take the card now, charge when they end
        trial_end: getFirstChargeTime(user.free_until),
      },
    })

    return NextResponse.json({ url: session.url })
  } catch (err) {
    console.error('[Billing] Checkout failed:', err)
    return NextResponse.json(
      { error: 'Unable to start checkout. Please try again.' },
      { status: 500 }
    )
  }
}
