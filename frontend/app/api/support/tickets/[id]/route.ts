import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createServerClient } from '@/lib/supabase/server'
import { ensureUserExists } from '@/lib/supabase/ensure-user'
import { replySchema } from '@/lib/validation/support'

/**
 * POST /api/support/tickets/[id]
 * Reply to your own ticket. Reopens it if it was resolved or closed.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId: clerkId } = await auth()
  if (!clerkId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = replySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
  }

  const userId = await ensureUserExists()
  if (!userId) return NextResponse.json({ error: 'Failed to sync user' }, { status: 500 })

  const { id } = await params
  const supabase = createServerClient()

  const { data: ticket } = await supabase
    .from('support_tickets')
    .select('id, status')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  if (!ticket) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

  const { error } = await supabase.from('ticket_replies').insert({
    ticket_id: id,
    author_type: 'user',
    author_id: userId,
    message: parsed.data.message,
  })
  if (error) {
    console.error('[Support] Reply failed:', error.message)
    return NextResponse.json({ error: 'Failed to send reply' }, { status: 500 })
  }

  if (ticket.status === 'resolved' || ticket.status === 'closed') {
    await supabase.from('support_tickets').update({ status: 'open' }).eq('id', id)
  }
  return NextResponse.json({ success: true }, { status: 201 })
}
