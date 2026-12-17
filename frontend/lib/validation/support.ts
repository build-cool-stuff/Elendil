import { z } from 'zod'

const message = z.string().trim().min(1, 'Message is required').max(5000)

export const createTicketSchema = z.object({
  subject: z.string().trim().min(1, 'Subject is required').max(255),
  message,
})

export const replySchema = z.object({ message })
