import { createClient } from 'npm:@supabase/supabase-js@2.119.1';
import { validateManageUserRequest, wouldRemoveLastActiveAdmin } from '../_shared/manage-user-validation.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

function defaultApiKey(primaryName: string, legacyName: string): string {
  const value = Deno.env.get(primaryName);
  if (value) {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed.default === 'string' && parsed.default) return parsed.default;
    } catch {
      if (!value.trim().startsWith('{')) return value;
    }
  }
  return Deno.env.get(legacyName) ?? '';
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const projectUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = defaultApiKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
  const serviceRoleKey = defaultApiKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!projectUrl || !anonKey || !serviceRoleKey) return json({ error: 'server_configuration_missing' }, 500);
  if (!token) return json({ error: 'unauthorized' }, 401);

  const callerClient = createClient(projectUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user: caller }, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !caller) return json({ error: 'unauthorized' }, 401);

  const adminClient = createClient(projectUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: callerProfile, error: profileError } = await adminClient
    .from('profiles').select('role,is_active').eq('id', caller.id).maybeSingle();
  if (profileError) return json({ error: 'could_not_verify_admin' }, 500);
  if (callerProfile?.role !== 'admin' || callerProfile?.is_active !== true) return json({ error: 'admin_only' }, 403);

  let rawBody: unknown;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 8192) return json({ error: 'request_too_large' }, 413);
    rawBody = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  let input: ReturnType<typeof validateManageUserRequest>;
  try { input = validateManageUserRequest(rawBody, caller.id); }
  catch (error) { return json({ error: (error as { code?: string })?.code ?? 'invalid_request' }, 400); }

  const { data: target, error: targetError } = await adminClient
    .from('profiles').select('id,email,full_name,role,is_active').eq('id', input.userId).maybeSingle();
  if (targetError) return json({ error: 'could_not_load_target_user' }, 500);
  if (!target) return json({ error: 'user_not_found' }, 404);

  if (input.action === 'confirm') {
    const { error } = await callerClient.rpc('admin_confirm_profile_access', {
      target_user_id: input.userId,
      new_role: input.role,
    });
    if (error) return json({ error: error.message.includes('último administrador') ? 'last_active_admin' : 'could_not_confirm_profile' }, 400);
    return json({ ok: true, action: 'confirm' });
  }

  if (input.action === 'edit') {
    const { error } = await callerClient.rpc('admin_edit_profile_access', {
      target_user_id: input.userId,
      new_role: input.role,
      new_is_active: input.isActive,
      new_full_name: input.fullName,
    });
    if (error) return json({ error: error.message.includes('último administrador') ? 'last_active_admin' : 'could_not_update_profile' }, 400);
    return json({ ok: true, action: 'edit' });
  }

  const { count: activeAdminCount, error: countError } = await adminClient
    .from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('is_active', true);
  if (countError || activeAdminCount === null) return json({ error: 'could_not_verify_admin_count' }, 500);
  if (wouldRemoveLastActiveAdmin(target, 'delete', activeAdminCount)) return json({ error: 'last_active_admin' }, 409);

  const audit = (outcome: 'attempted' | 'success' | 'failure', details: Record<string, unknown>) => adminClient
    .from('audit_logs').insert({
      actor_user_id: caller.id,
      actor_username: caller.email ?? caller.id,
      action: 'delete',
      resource_type: 'profile',
      resource_id: input.userId,
      outcome,
      details: { ...details, source: 'manage-user' },
    });
  const { error: auditStartError } = await audit('attempted', { target_email: target.email });
  if (auditStartError) return json({ error: 'audit_write_failed' }, 500);

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(input.userId);
  if (deleteError) {
    await audit('failure', { target_email: target.email, error: deleteError.message });
    return json({ error: 'could_not_delete_auth_user' }, 500);
  }
  const { error: auditEndError } = await audit('success', { target_email: target.email });
  if (auditEndError) return json({ error: 'delete_completed_audit_incomplete', deleted: true }, 500);
  return json({ ok: true, action: 'delete' });
});
