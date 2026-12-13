# Backend API contract

## `POST /functions/v1/ingest-sensor-data`

Accepts one physical ultrasonic measurement from the local bridge. It is not a browser API and does not accept `manual` or `simulated` sources.

### Authentication

`Authorization: Bearer <EXCEPTIONOPS_SENSOR_INGEST_TOKEN>` and `Content-Type: application/json` are required. The Supabase service role remains inside the Edge Function.

### Request

```json
{
  "device_id": "EXO-ARDUINO-001",
  "robot_id": "ROBOT-001",
  "sensor_id": "SENSOR-001",
  "measurement_type": "ultrasonic_distance",
  "distance": 35.4,
  "unit": "cm",
  "source": "hardware",
  "event_id": "42",
  "uptime_ms": 42000,
  "timestamp": "2026-11-23T12:00:00.000Z",
  "timestamp_source": "bridge"
}
```

The IDs above are examples, not provisioned production records. Supply `event_id` or `timestamp` (or both) so retries can be deduplicated. `uptime_ms` and `timestamp_source` are optional. Without a timestamp, the server records receive time and labels it `server_received`; in that case `event_id` is required. The bridge supplies a UTC receive timestamp and labels it `bridge`; the UNO itself has no real-time clock.

Constraints: JSON object ≤16 KiB; IDs 1–120 characters matching letters, numbers, `_`, `.`, `:`, or `-`; measurement type exactly `ultrasonic_distance`; unit `cm`; source `hardware`; distance finite, nonnegative, and no more than 1,000,000 cm. Values below 2 cm or above 400 cm are stored as out of range.

### Responses

- `201`: new measurement stored.
- `200`: idempotent duplicate accepted; returns the existing measurement ID.
- `400`: malformed payload.
- `401`: missing or invalid bridge token.
- `405`: method other than POST/OPTIONS.
- `413`: body over 16 KiB.
- `415`: content type is not JSON.
- `500`: server configuration or persistence error.

Successful response:

```json
{
  "accepted": true,
  "duplicate": false,
  "measurement_id": "<uuid>",
  "reading_status": "valid",
  "obstacle_candidate": true,
  "threshold_configured": true,
  "source": "hardware"
}
```

`obstacle_candidate` is false unless a valid reading is at or below the optional server threshold. Creating the candidate does not update the legacy `public.obstacles` table or create an incident.
