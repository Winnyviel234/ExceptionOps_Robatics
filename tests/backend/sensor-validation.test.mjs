import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventKey, normalizeSensorPayload } from '../../supabase/functions/_shared/sensor-validation.mjs';

const validPayload = (overrides = {}) => ({
  device_id: 'EXO-ARDUINO-TEST',
  robot_id: 'ROBOT-TEST',
  sensor_id: 'SENSOR-TEST',
  measurement_type: 'ultrasonic_distance',
  distance: 35.4,
  unit: 'cm',
  source: 'hardware',
  event_id: 'event-1',
  ...overrides,
});

test('normalizes a valid hardware measurement and marks bridge time', () => {
  const reading = normalizeSensorPayload(validPayload({ timestamp: '2026-11-23T12:00:00Z' }));
  assert.equal(reading.distance_cm, 35.4);
  assert.equal(reading.source, 'hardware');
  assert.equal(reading.timestamp_source, 'bridge');
  assert.equal(reading.reading_status, 'valid');
});

test('uses server receive time when a device timestamp is unavailable', () => {
  const reading = normalizeSensorPayload(validPayload(), new Date('2026-11-23T12:00:00Z'));
  assert.equal(reading.measured_at, '2026-11-23T12:00:00.000Z');
  assert.equal(reading.timestamp_source, 'server_received');
});

test('rejects non-object payloads and non-hardware sources', () => {
  assert.throws(() => normalizeSensorPayload([]), /objeto JSON/);
  assert.throws(() => normalizeSensorPayload(validPayload({ source: 'simulated' })), /únicamente source=hardware/);
});

test('rejects malformed identifiers, measurement types, units and distances', () => {
  assert.throws(() => normalizeSensorPayload(validPayload({ robot_id: 'bad id' })), /robot_id/);
  assert.throws(() => normalizeSensorPayload(validPayload({ measurement_type: 'temperature' })), /measurement_type/);
  assert.throws(() => normalizeSensorPayload(validPayload({ unit: 'inch' })), /unit/);
  assert.throws(() => normalizeSensorPayload(validPayload({ distance: Number.NaN })), /distance/);
  assert.throws(() => normalizeSensorPayload(validPayload({ distance: -1 })), /distance/);
});

test('preserves out-of-range ultrasonic results as invalid readings', () => {
  assert.equal(normalizeSensorPayload(validPayload({ distance: 0 })).reading_status, 'out_of_range');
  assert.equal(normalizeSensorPayload(validPayload({ distance: 401 })).reading_status, 'out_of_range');
});

test('rejects invalid dates, source labels and event ids', () => {
  assert.throws(() => normalizeSensorPayload(validPayload({ timestamp: 'not-a-date' })), /timestamp/);
  assert.throws(() => normalizeSensorPayload(validPayload({ timestamp_source: 'unknown' })), /timestamp_source/);
  assert.throws(() => normalizeSensorPayload(validPayload({ event_id: 'invalid id' })), /event_id/);
});

test('event key is stable for a device event id and changes for a different id', async () => {
  const first = await createEventKey(normalizeSensorPayload(validPayload({ event_id: 'event-1' })));
  const retry = await createEventKey(normalizeSensorPayload(validPayload({ event_id: 'event-1', distance: 27 })));
  const other = await createEventKey(normalizeSensorPayload(validPayload({ event_id: 'event-2' })));
  assert.equal(first, retry);
  assert.notEqual(first, other);
  assert.match(first, /^[0-9a-f]{64}$/);
});

test('requires a stable event id when no timestamp is provided', () => {
  assert.throws(() => normalizeSensorPayload(validPayload({ event_id: null })), /event_id o timestamp/);
});
