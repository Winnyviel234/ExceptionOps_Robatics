import { createClient } from 'npm:@supabase/supabase-js@2.119.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

function apiKey(primaryName: string, legacyName: string): string {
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

function randomText(byteCount: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteCount));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function randomPeerId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `eo-${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function digest(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const projectUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = apiKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
  const serviceKey = apiKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
  if (!projectUrl || !anonKey || !serviceKey) return json({ error: 'server_configuration_missing' }, 500);
  let body: unknown;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 4096) return json({ error: 'request_too_large' }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: 'invalid_json' }, 400); }
  if (!isRecord(body) || typeof body.action !== 'string') return json({ error: 'invalid_body' }, 400);

  const admin = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  if (body.action === 'create') {
    const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return json({ error: 'unauthorized' }, 401);
    const callerClient = createClient(projectUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error: authError } = await callerClient.auth.getUser(token);
    if (authError || !user) return json({ error: 'unauthorized' }, 401);

    const robotId = typeof body.robotId === 'string' ? body.robotId.trim() : '';
    if (!robotId || robotId.length > 120) return json({ error: 'invalid_robot_id' }, 400);
    const { data: profile, error: profileError } = await admin.from('profiles')
      .select('role,is_active').eq('id', user.id).maybeSingle();
    if (profileError) return json({ error: 'could_not_verify_profile' }, 500);
    if (!profile || profile.is_active !== true || !['admin', 'supervisor', 'technician'].includes(profile.role)) {
      return json({ error: 'active_profile_required' }, 403);
    }
    const { data: robot, error: robotError } = await admin.from('robots').select('id').eq('id', robotId).maybeSingle();
    if (robotError) return json({ error: 'could_not_verify_robot' }, 500);
    if (!robot) return json({ error: 'robot_not_found' }, 404);

    const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
    const peerId = randomPeerId();
    const desktopToken = randomText(32);
    const codeHash = await digest(serviceKey, `code:${code}`);
    const desktopHash = await digest(serviceKey, `desktop:${desktopToken}`);
    const { data, error } = await admin.rpc('exceptionops_issue_mobile_scanner_pairing', {
      p_owner_user_id: user.id,
      p_robot_id: robotId,
      p_code_hash: codeHash,
      p_peer_id: peerId,
      p_desktop_token_hash: desktopHash,
    });
    if (error) {
      if (error.code === '55P03' || error.message.includes('pairing_rate_limited')) return json({ error: 'pairing_rate_limited' }, 429);
      if (error.code === 'P0002' || error.message.includes('robot_not_found')) return json({ error: 'robot_not_found' }, 404);
      if (error.code === '42501') return json({ error: 'active_profile_required' }, 403);
      return json({ error: 'could_not_create_pairing' }, 500);
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.pairing_id || !row?.expires_at) return json({ error: 'could_not_create_pairing' }, 500);
    return json({ ok: true, code, peerId, desktopToken, pairingId: row.pairing_id, expiresAt: row.expires_at });
  }

  if (body.action === 'claim') {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const source = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-real-ip')
      ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown-client';
    const sourceHash = await digest(serviceKey, `source:${source.slice(0, 128)}`);
    const mobileToken = randomText(32);
    const { data, error } = await admin.rpc('exceptionops_claim_mobile_scanner_pairing', {
      p_code_hash: await digest(serviceKey, `code:${code}`),
      p_source_hash: sourceHash,
      p_mobile_token_hash: await digest(serviceKey, `mobile:${mobileToken}`),
    });
    if (error) return json({ error: 'could_not_claim_pairing' }, 500);
    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.ok) {
      const status = result?.reason === 'rate_limited' ? 429 : 400;
      return json({ error: result?.reason ?? 'invalid_code' }, status);
    }
    return json({ ok: true, pairingId: result.pairing_id, peerId: result.peer_id, robotId: result.robot_id, mobileToken });
  }

  if (body.action === 'verify') {
    const pairingId = typeof body.pairingId === 'string' ? body.pairingId : '';
    const desktopToken = typeof body.desktopToken === 'string' ? body.desktopToken : '';
    const mobileToken = typeof body.mobileToken === 'string' ? body.mobileToken : '';
    if (!/^[0-9a-f-]{36}$/i.test(pairingId) || !desktopToken || !mobileToken) return json({ error: 'invalid_pairing_ticket' }, 400);
    const { data: pairing, error } = await admin.from('eo_mobile_scanner_pairings')
      .select('owner_user_id,robot_id,status,connected_at,desktop_token_hash,mobile_token_hash')
      .eq('id', pairingId).maybeSingle();
    if (error) return json({ error: 'could_not_verify_pairing' }, 500);
    if (!pairing || pairing.status !== 'connected' || !pairing.connected_at) return json({ error: 'pairing_not_active' }, 403);
    const connectedAt = Date.parse(pairing.connected_at);
    if (!Number.isFinite(connectedAt) || Date.now() - connectedAt > 24 * 60 * 60 * 1000) return json({ error: 'pairing_expired' }, 403);
    const expectedDesktop = await digest(serviceKey, `desktop:${desktopToken}`);
    const expectedMobile = await digest(serviceKey, `mobile:${mobileToken}`);
    if (expectedDesktop !== pairing.desktop_token_hash || expectedMobile !== pairing.mobile_token_hash) return json({ error: 'pairing_not_authorized' }, 403);
    const { data: profile, error: profileError } = await admin.from('profiles').select('is_active').eq('id', pairing.owner_user_id).maybeSingle();
    if (profileError) return json({ error: 'could_not_verify_profile' }, 500);
    if (profile?.is_active !== true) return json({ error: 'active_profile_required' }, 403);
    const { error: touchError } = await admin.from('eo_mobile_scanner_pairings')
      .update({ last_seen_at: new Date().toISOString() }).eq('id', pairingId);
    if (touchError) return json({ error: 'could_not_update_pairing' }, 500);
    return json({ ok: true, robotId: pairing.robot_id });
  }

  return json({ error: 'unsupported_action' }, 400);
});
