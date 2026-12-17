/**
 * True only for http(s) URLs. Blocks javascript:, data: and similar schemes,
 * which would run on our own domain when the bridge page redirects.
 */
export function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    const { protocol } = new URL(value)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}
