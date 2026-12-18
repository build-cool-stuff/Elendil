import { z } from 'zod'
import { MAX_FREE_MONTHS } from '@/lib/billing/free-months'

const amount = z
  .number({ invalid_type_error: 'Enter a number' })
  .min(0, 'A price cannot be below $0')
  .max(100000, 'A price cannot be above $100,000')
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'Use at most 2 decimal places')

export const priceChangeSchema = z
  .object({
    // Made by the browser once per save, so a double click cannot save twice
    request_id: z.string().uuid(),
    flat_monthly_aud: amount,
    per_scan_aud: amount,
    // 0 turns the offer off
    free_months: z
      .number({ invalid_type_error: 'Enter the number of free months' })
      .int('Use a whole number of months')
      .min(0, 'Free months cannot be below 0')
      .max(MAX_FREE_MONTHS, `Use ${MAX_FREE_MONTHS} free months or fewer`),
  })
  .refine((p) => p.flat_monthly_aud > 0 || p.per_scan_aud > 0, {
    message: 'Set at least one price above $0',
  })
