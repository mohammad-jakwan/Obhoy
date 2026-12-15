// Supabase keys. New projects have opaque keys (sb_publishable_..., sb_secret_...),
// which Supabase wants on the apikey header only. Older projects have JWT keys
// (anon, service_role), which also go on Authorization: Bearer. Both work here,
// under either name.

/** Server-only key: SUPABASE_SECRET_KEY (new) or SUPABASE_SERVICE_ROLE_KEY (old). */
export function secretKey(): string | undefined {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || undefined;
}

/** Public key: SUPABASE_PUBLISHABLE_KEY (new) or SUPABASE_ANON_KEY (old). */
export function publishableKey(): string | undefined {
  return process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || undefined;
}

export function supabaseUrl(): string | undefined {
  const url = process.env.SUPABASE_URL?.trim();
  return url ? url.replace(/\/+$/, '') : undefined;
}

/** The headers that carry a key, in the form Supabase expects for its kind. */
export function keyHeaders(key: string): Record<string, string> {
  return key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}
