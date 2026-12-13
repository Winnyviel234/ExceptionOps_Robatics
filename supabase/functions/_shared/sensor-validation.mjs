const ID_PATTERN = /^[A-Za-z0-9_.:-]{1,120}$/;
const EVENT_PATTERN = /^[A-Za-z0-9_.:-]{1,160}$/;
const MAX_DISTANCE_CM = 1000000;
const MIN_VALID_DISTANCE_CM = 2;
const MAX_VALID_DISTANCE_CM = 400;

export function normalizeSensorPayload(input, now = new Date()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('El cuerpo debe ser un objeto JSON.');
  }

  const requiredId = (name) => {
    const value = input[name];
    if (typeof value !== 'string' || !ID_PATTERN.test(value.trim())) {
      throw new TypeError(`${name} no es válido.`);
    }
    return value.trim();
  };

  const device_id = requiredId('device_id');
  const robot_id = requiredId('robot_id');
  const sensor_id = requiredId('sensor_id');
  if (input.measurement_type !== 'ultrasonic_distance') {
    throw new TypeError('measurement_type debe ser ultrasonic_distance.');
  }
  if (input.source !== 'hardware') {
    throw new TypeError('Esta ruta acepta únicamente source=hardware.');
  }
  if (typeof input.distance !== 'number' || !Number.isFinite(input.distance) || input.distance < 0 || input.distance > MAX_DISTANCE_CM) {
    throw new TypeError('distance debe ser un número finito no negativo en centímetros.');
  }
  if (typeof input.unit !== 'string' || input.unit.trim().toLowerCase() !== 'cm') {
    throw new TypeError('unit debe ser cm.');
  }

  const hasTimestamp = input.timestamp != null && input.timestamp !== '';
  const timestamp_source = input.timestamp_source ?? (hasTimestamp ? 'bridge' : 'server_received');
  if (!['device', 'bridge', 'server_received'].includes(timestamp_source)) {
    throw new TypeError('timestamp_source no es válido.');
  }
  if (hasTimestamp && timestamp_source === 'server_received') {
    throw new TypeError('Un timestamp proporcionado debe indicar device o bridge.');
  }
  if (!hasTimestamp && timestamp_source !== 'server_received') {
    throw new TypeError('Sin timestamp, timestamp_source debe ser server_received.');
  }
  let measured_at;
  if (!hasTimestamp) {
    measured_at = now.toISOString();
  } else {
    if (typeof input.timestamp !== 'string' || !Number.isFinite(Date.parse(input.timestamp))) {
      throw new TypeError('timestamp debe ser una fecha ISO válida.');
    }
    measured_at = new Date(input.timestamp).toISOString();
  }

  const event_id = input.event_id == null ? null : input.event_id;
  if (event_id !== null && (typeof event_id !== 'string' || !EVENT_PATTERN.test(event_id.trim()))) {
    throw new TypeError('event_id no es válido.');
  }
  if (!event_id && !hasTimestamp) {
    throw new TypeError('event_id o timestamp es obligatorio para deduplicar reintentos.');
  }
  const uptime_ms = input.uptime_ms == null ? null : input.uptime_ms;
  if (uptime_ms !== null && (!Number.isSafeInteger(uptime_ms) || uptime_ms < 0)) {
    throw new TypeError('uptime_ms debe ser un entero no negativo.');
  }

  const validRange = input.distance >= MIN_VALID_DISTANCE_CM && input.distance <= MAX_VALID_DISTANCE_CM;
  return {
    device_id,
    robot_id,
    sensor_id,
    measurement_type: 'ultrasonic_distance',
    distance_cm: Math.round(input.distance * 100) / 100,
    reading_status: validRange ? 'valid' : 'out_of_range',
    unit: 'cm',
    source: 'hardware',
    measured_at,
    timestamp_source,
    event_id: event_id?.trim() ?? null,
    uptime_ms,
    payload: {
      device_id,
      robot_id,
      sensor_id,
      measurement_type: 'ultrasonic_distance',
      distance: Math.round(input.distance * 100) / 100,
      unit: 'cm',
      source: 'hardware',
      timestamp: measured_at,
      timestamp_source,
      ...(event_id ? { event_id: event_id.trim() } : {}),
      ...(uptime_ms !== null ? { uptime_ms } : {}),
    },
  };
}

export async function createEventKey(reading) {
  const identity = reading.event_id
    ? `${reading.device_id}:${reading.event_id}`
    : `${reading.device_id}:${reading.robot_id}:${reading.sensor_id}:${reading.measured_at}:${reading.distance_cm}`;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

