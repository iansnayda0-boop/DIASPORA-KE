import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../../utils/AppError.js';
import { mapPhaseError } from '../../utils/supabaseErrors.js';
import type { LanguagePreference, PrivacySettings, VerificationRequest, VerificationStatus, VerificationType } from './verification.types.js';

const NOT_READY = 'The verification tables are not set up on the server yet';

function mapError(error: any, fallback: string): AppError {
  return mapPhaseError(error, NOT_READY, new AppError(500, 'VERIFICATION_STORE_ERROR', fallback));
}

async function callRpc<T>(client: SupabaseClient, fn: string, args: Record<string, unknown>, fallback: string): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw mapError(error, fallback);
  return data as T;
}

export async function createVerificationRequest(
  client: SupabaseClient,
  input: { userId: string; type: VerificationType; details: string; documentPath?: string | null; documentType?: string },
): Promise<VerificationRequest> {
  const { data, error } = await client
    .from('verification_requests')
    .insert({
      user_id: input.userId,
      verification_type: input.type,
      details: input.details,
      document_path: input.documentPath ?? null,
    })
    .select('*')
    .single();
  if (error) throw mapError(error, 'The verification request could not be created');
  if (input.documentPath && input.documentType) {
    const { error: docError } = await client.from('verification_documents').insert({
      request_id: (data as VerificationRequest).id,
      storage_path: input.documentPath,
      document_type: input.documentType,
    });
    if (docError) throw mapError(docError, 'The verification document could not be saved');
  }
  return data as VerificationRequest;
}

export async function listVerificationRequests(
  client: SupabaseClient,
  options: { status?: VerificationStatus; type?: VerificationType; page: number; limit: number },
): Promise<VerificationRequest[]> {
  let query = client.from('verification_requests').select('*').order('submitted_at', { ascending: false });
  if (options.status) query = query.eq('status', options.status);
  if (options.type) query = query.eq('verification_type', options.type);
  query = query.range((options.page - 1) * options.limit, options.page * options.limit - 1);
  const { data, error } = await query;
  if (error) throw mapError(error, 'Verification requests could not be loaded');
  return (data ?? []) as VerificationRequest[];
}

export async function getVerificationRequest(client: SupabaseClient, id: string): Promise<VerificationRequest | null> {
  const { data, error } = await client.from('verification_requests').select('*').eq('id', id).maybeSingle();
  if (error) throw mapError(error, 'The verification request could not be loaded');
  return (data as VerificationRequest | null) ?? null;
}

export async function updateVerificationRequest(
  client: SupabaseClient,
  id: string,
  patch: Partial<VerificationRequest>,
): Promise<VerificationRequest> {
  const { data, error } = await client.from('verification_requests').update(patch).eq('id', id).select('*').single();
  if (error) throw mapError(error, 'The verification request could not be updated');
  return data as VerificationRequest;
}

export async function listUserVerificationRequests(client: SupabaseClient, userId: string): Promise<VerificationRequest[]> {
  const { data, error } = await client
    .from('verification_requests')
    .select('*')
    .eq('user_id', userId)
    .order('submitted_at', { ascending: false });
  if (error) throw mapError(error, 'Your verification requests could not be loaded');
  return (data ?? []) as VerificationRequest[];
}

export async function getPrivacySettings(client: SupabaseClient, userId: string): Promise<PrivacySettings | null> {
  const { data, error } = await client.from('user_privacy_settings').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw mapError(error, 'Privacy settings could not be loaded');
  return (data as PrivacySettings | null) ?? null;
}

export async function upsertPrivacySettings(client: SupabaseClient, userId: string, patch: Record<string, unknown>): Promise<PrivacySettings> {
  const { data, error } = await client
    .from('user_privacy_settings')
    .upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    .select('*')
    .single();
  if (error) throw mapError(error, 'Privacy settings could not be saved');
  return data as PrivacySettings;
}

export async function getLanguagePreference(client: SupabaseClient, userId: string): Promise<LanguagePreference | null> {
  const { data, error } = await client.from('user_language_preferences').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw mapError(error, 'Language preference could not be loaded');
  return (data as LanguagePreference | null) ?? null;
}

export async function upsertLanguagePreference(client: SupabaseClient, userId: string, languageCode: string): Promise<LanguagePreference> {
  const { data, error } = await client
    .from('user_language_preferences')
    .upsert({ user_id: userId, language_code: languageCode, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    .select('*')
    .single();
  if (error) throw mapError(error, 'Language preference could not be saved');
  return data as LanguagePreference;
}
