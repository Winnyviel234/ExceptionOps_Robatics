# Obstacle detection backend

## Implemented flow

HC-SR04 -> Arduino UNO R3 JSONL over USB Serial -> Python bridge -> HTTPS Edge Function -> `eo_sensor_measurements` -> optional `eo_obstacle_detections` candidate.

The Edge Function authenticates the bridge token, rejects non-JSON or oversized requests, validates identifiers/type/unit/value/time, derives an idempotency key, stores the reading, and optionally creates a candidate under the configured distance threshold. Invalid physical-range values are retained as `out_of_range` for diagnostics. Repeated event IDs resolve to one measurement and one candidate.

## Classification and incidents

New candidates start as `Unclassified` / `New`. This backend does not infer static/moving/path blockage, claim that an obstacle was independently verified, assign responsibility, create an incident, or control a robot. Those workflows depend on the real legacy schema and service contracts, which are not in this repository.

## Threshold

`EXCEPTIONOPS_OBSTACLE_THRESHOLD_CM` is optional and must be between 0 and 400. It is server configuration, not a sensor reading. If absent, the function records only raw measurements. Configure a value based on the sensor installation and operational policy; the default is intentionally absent.

## Limits

The bridge supplies receive time because an Arduino UNO has no real-time clock. `timestamp_source=bridge` explicitly labels the limitation. No sensor hardware was available for validation. The candidate table is a workflow foundation, not a safety-rated detector.
