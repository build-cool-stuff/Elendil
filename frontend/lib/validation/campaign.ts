import { z } from 'zod'
import { isSafeHttpUrl } from './url'

const destinationUrl = z
  .string()
  .trim()
  .refine(isSafeHttpUrl, 'Destination must be a valid http(s) URL')

const cookieDuration = z.union([z.literal(30), z.literal(60), z.literal(90)], {
  errorMap: () => ({ message: 'Cookie duration must be 30, 60, or 90 days' }),
})

const name = z.string().trim().min(1, 'Name is required').max(255)
const description = z.string().trim().max(2000).nullish()
const bridgeDuration = z.number().int().min(100).max(5000)

export const createCampaignSchema = z.object({
  name,
  description,
  destination_url: destinationUrl,
  cookie_duration_days: cookieDuration.default(30),
  custom_tracking_code: z.string().trim().max(32).optional(),
  bridge_duration_ms: bridgeDuration.default(800),
})

export const updateCampaignSchema = z
  .object({
    name,
    description,
    destination_url: destinationUrl,
    cookie_duration_days: cookieDuration,
    status: z.enum(['active', 'paused', 'archived']),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'No valid fields to update')
