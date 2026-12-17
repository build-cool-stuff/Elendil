/**
 * Signed token passed from the redirect handler to the tracking endpoint.
 *
 * The tracking endpoint is public and can create a charge, so it must not
 * trust values from the browser. Only a token made by /go/[slug] is accepted.
 */

const MAX_AGE_MS = 10 * 60 * 1000

export interface ScanToken {
  eventId: string
  isFirstScan: boolean
}

async function getKey(): Promise<CryptoKey> {
  const secret = process.env.ENCRYPTION_KEY
  if (!secret) throw new Error('ENCRYPTION_KEY environment variable is not set')
  const encoder = new TextEncoder()
  // Derive a separate key so the encryption key is never used directly
  const material = await crypto.subtle.digest('SHA-256', encoder.encode(`scan-token:${secret}`))
  return crypto.subtle.importKey('raw', material, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null
  const bytes = new Uint8Array(32)
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

export async function signScanToken(campaignId: string, token: ScanToken): Promise<string> {
  const payload = `${token.eventId}.${token.isFirstScan ? 1 : 0}.${Date.now()}`
  const signature = await crypto.subtle.sign(
    'HMAC',
    await getKey(),
    new TextEncoder().encode(`${campaignId}.${payload}`)
  )
  return `${payload}.${toHex(signature)}`
}

export async function verifyScanToken(
  campaignId: string,
  raw: unknown
): Promise<ScanToken | null> {
  if (typeof raw !== 'string') return null
  const [eventId, first, issuedAt, signature, ...rest] = raw.split('.')
  const signatureBytes = fromHex(signature ?? '')
  if (!signatureBytes || rest.length > 0) return null

  const valid = await crypto.subtle.verify(
    'HMAC',
    await getKey(),
    signatureBytes,
    new TextEncoder().encode(`${campaignId}.${eventId}.${first}.${issuedAt}`)
  )
  if (!valid) return null

  const age = Date.now() - Number(issuedAt)
  if (!(age >= 0 && age <= MAX_AGE_MS)) return null

  return { eventId, isFirstScan: first === '1' }
}
