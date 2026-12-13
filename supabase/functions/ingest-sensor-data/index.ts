import { createClient } from 'npm:@supabase/supabase-js@2.119.1';
import { createEventKey, normalizeSensorPayload } from '../_shared/sensor-validation.mjs';

const MAX_BODY_BYTES = 16_384;
const encoder = new TextEncoder();
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: corsHeaders });

function constantTimeEqual(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let difference = a.length ^ b.length;
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) difference |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return difference === 0;
}

async function readLimitedBody(request) {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new RangeError('payload_too_large');
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new RangeError('payload_too_large');
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

function readThreshold() {
  const raw = Deno.env.get('EXCEPTIONOPS_OBSTACLE_THRESHOLD_CM');
  if (!raw) return null;
  const threshold = Number(raw);
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 400) {
    throw new Error('EXCEPTIONOPS_OBSTACLE_THRESHOLD_CM debe estar entre 0 y 400 cm.');
  }
  return threshold;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const expectedToken = Deno.env.get('EXCEPTIONOPS_SENSOR_INGEST_TOKEN') ?? '';
  const suppliedToken = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!expectedToken || !suppliedToken || expectedToken.length > 512 || suppliedToken.length > 512 || !constantTimeEqual(suppliedToken, expectedToken)) {
    return json({ error: 'unauthorized' }, 401);
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) return json({ error: 'content_type_must_be_json' }, 415);

  let bodyText;
  try {
    bodyText = await readLimitedBody(request);
  } catch (error) {
    if (error instanceof RangeError) return json({ error: 'payload_too_large' }, 413);
    return json({ error: 'invalid_body' }, 400);
  }

  let reading;
  try {
    reading = normalizeSensorPayload(JSON.parse(bodyText));
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'invalid_payload' }, 400);
  }

  const projectUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!projectUrl || !serviceKey) {
    console.error('Sensor ingestion is missing Supabase server configuration.');
    return json({ error: 'server_configuration_error' }, 500);
  }

  let threshold;
  try {
    threshold = readThreshold();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Invalid threshold configuration.');
    return json({ error: 'server_configuration_error' }, 500);
  }

  const client = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let eventKey;
  try {
    eventKey = await createEventKey(reading);
  } catch {
    console.error('Could not create sensor idempotency key.');
    return json({ error: 'server_configuration_error' }, 500);
  }
  const row = {
    device_id: reading.device_id,
    robot_id: reading.robot_id,
    sensor_id: reading.sensor_id,
    measurement_type: reading.measurement_type,
    distance_cm: reading.distance_cm,
    reading_status: reading.reading_status,
    unit: reading.unit,
    source: reading.source,
    event_key: eventKey,
    measured_at: reading.measured_at,
    timestamp_source: reading.timestamp_source,
    payload: reading.payload,
  };

  const { data: inserted, error: insertError } = await client
    .from('eo_sensor_measurements')
    .upsert(row, { onConflict: 'event_key', ignoreDuplicates: true })
    .select('id,event_key')
    .maybeSingle();
  if (insertError) {
    console.error('Sensor measurement persistence failed:', insertError.code ?? 'unknown');
    return json({ error: 'persistence_failed' }, 500);
  }

  let measurement = inserted;
  const duplicate = !inserted;
  if (!measurement) {
    const { data, error } = await client.from('eo_sensor_measurements').select('id,event_key').eq('event_key', eventKey).single();
    if (error || !data) {
      console.error('Could not retrieve idempotent sensor measurement:', error?.code ?? 'unknown');
      return json({ error: 'persistence_failed' }, 500);
    }
    measurement = data;
  }

  const obstacleCandidate = threshold !== null && reading.reading_status === 'valid' && reading.distance_cm <= threshold;
  if (obstacleCandidate) {
    const { error } = await client.from('eo_obstacle_detections').upsert({
      measurement_id: measurement.id,
      device_id: reading.device_id,
      robot_id: reading.robot_id,
      sensor_id: reading.sensor_id,
      classification: 'Unclassified',
      distance_cm: reading.distance_cm,
      threshold_cm: threshold,
      status: 'New',
      detected_at: reading.measured_at,
    }, { onConflict: 'measurement_id', ignoreDuplicates: true });
    if (error) {
      console.error('Obstacle candidate persistence failed:', error.code ?? 'unknown');
      return json({ error: 'detection_persistence_failed', measurement_id: measurement.id }, 500);
    }
  }

  return json({
    accepted: true,
    duplicate,
    measurement_id: measurement.id,
    reading_status: reading.reading_status,
    obstacle_candidate: obstacleCandidate,
    threshold_configured: threshold !== null,
    source: 'hardware',
  }, duplicate ? 200 : 201);
});
