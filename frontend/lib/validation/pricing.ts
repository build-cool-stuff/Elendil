import { z } from 'zod'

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
  })
  .refine((p) => p.flat_monthly_aud > 0 || p.per_scan_aud > 0, {
    message: 'Set at least one price above $0',
  })
