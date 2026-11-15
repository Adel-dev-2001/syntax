/**
 * Produces a non-reversible truncated SHA-256 key fingerprint (16 hex characters)
 * for invalidating cached model lists when the active API key changes.
 */
export async function computeKeyFingerprint(apiKey: string): Promise<string> {
  const trimmed = apiKey.trim();
  if (!trimmed) return '';

  if (typeof crypto === 'undefined' || !crypto.subtle?.digest) {
    // Avoid falling back to weak 32-bit hashes; callers bypass caching when empty.
    return '';
  }

  const encoded = new TextEncoder().encode(trimmed);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = Array.from(new Uint8Array(digest));
  return bytes
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}
