import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createServerClient } from '@/lib/supabase/server'
import { ensureUserExists } from '@/lib/supabase/ensure-user'
import { createTicketSchema } from '@/lib/validation/support'

/**
 * GET /api/support/tickets
 * The signed-in user's tickets with their replies.
 */
export async function GET() {
  const { userId: clerkId } = await auth()
  if (!clerkId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = await ensureUserExists()
  if (!userId) return NextResponse.json({ error: 'Failed to sync user' }, { status: 500 })

  const { data, error } = await createServerClient()
    .from('support_tickets')
    .select(
      'id, subject, message, status, created_at, ticket_replies(id, author_type, message, created_at)'
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .order('created_at', { referencedTable: 'ticket_replies', ascending: true })
    .limit(50)

  if (error) {
    console.error('[Support] List failed:', error.message)
    return NextResponse.json({ error: 'Failed to load tickets' }, { status: 500 })
  }
  return NextResponse.json({ tickets: data })
}

/**
 * POST /api/support/tickets
 * Create a ticket.
 */
export async function POST(request: NextRequest) {
  const { userId: clerkId } = await auth()
  if (!clerkId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = createTicketSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
  }

  const userId = await ensureUserExists()
  if (!userId) return NextResponse.json({ error: 'Failed to sync user' }, { status: 500 })

  const { data, error } = await createServerClient()
    .from('support_tickets')
    .insert({ user_id: userId, ...parsed.data })
    .select('id')
    .single()

  if (error) {
    console.error('[Support] Create failed:', error.message)
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 })
  }
  return NextResponse.json(data, { status: 201 })
}
