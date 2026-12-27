/**
 * The Phase 1 module moved to config/supabase.ts, which now also holds the
 * public auth client and the configuration guards. This file stays so older
 * imports keep working.
 */
export { createUserClient, getAdminClient, getAuthClient } from '../config/supabase.js';
