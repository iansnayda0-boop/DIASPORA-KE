import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anon = process.env.SUPABASE_ANON_KEY;
if (!url || !service) {
  console.log('missing supabase config');
  process.exit(0);
}
const admin = createClient(url, service, { auth: { persistSession: false } });
const bucket = 'diaspora-status-media';

const bucketRes = await admin.storage.getBucket(bucket);
console.log('bucket:', bucketRes.error ? `ERROR ${bucketRes.error.message}` : JSON.stringify({ public: bucketRes.data.public, file_size_limit: bucketRes.data.file_size_limit, allowed: bucketRes.data.allowed_mime_types }));

const objects = [];
async function walk(prefix, depth) {
  const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) { console.log('list error:', error.message); return; }
  for (const item of data ?? []) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null || item.metadata === null) {
      if (depth < 4) await walk(path, depth + 1);
    } else {
      objects.push({ path, size: item.metadata?.size ?? null, mime: item.metadata?.mimetype ?? null });
    }
  }
}
await walk('', 0);
console.log('objects:', objects.length, 'sample:', JSON.stringify(objects.slice(0, 3).map((o) => ({ size: o.size, mime: o.mime }))));

const statusesRes = await admin.from('statuses').select('id,user_id,status_type,media_path,media_mime_type,media_size_bytes,created_at,expires_at').order('created_at', { ascending: false }).limit(50);
if (statusesRes.error) {
  console.log('statuses query error:', statusesRes.error.code, statusesRes.error.message);
} else {
  const rows = statusesRes.data ?? [];
  console.log('statuses rows:', rows.length, 'media rows:', rows.filter((r) => r.media_path).length);
  const objectSet = new Set(objects.map((o) => o.path));
  const mediaRows = rows.filter((r) => r.media_path);
  for (const r of mediaRows.slice(0, 10)) {
    console.log('media row:', JSON.stringify({ type: r.status_type, mime: r.media_mime_type, size: r.media_size_bytes, exists: objectSet.has(r.media_path), expired: new Date(r.expires_at).getTime() <= Date.now() }));
  }
  const missing = mediaRows.filter((r) => !objectSet.has(r.media_path)).length;
  console.log('media rows with missing object:', missing);
  const sample = mediaRows.find((r) => objectSet.has(r.media_path));
  if (sample) {
    const signed = await admin.storage.from(bucket).createSignedUrl(sample.media_path, 600);
    if (signed.error) {
      console.log('admin sign error:', signed.error.message);
    } else {
      const head = await fetch(signed.data.signedUrl, { method: 'GET', headers: { Range: 'bytes=0-31' } });
      console.log('admin signed url fetch status:', head.status, 'content-type:', head.headers.get('content-type'));
    }
    const anonClient = createClient(url, anon ?? '', { auth: { persistSession: false } });
    const anonSigned = await anonClient.storage.from(bucket).createSignedUrl(sample.media_path, 600);
    console.log('anon sign result:', anonSigned.error ? `DENIED/ERROR: ${anonSigned.error.message}` : 'ALLOWED (unexpected)');
  }
}
