# Serial protocol and hardware status

The HC-SR04 reports a distance sample to the Arduino over its digital trigger/echo pins. The sketch writes one JSON object per line over USB Serial at 115200 baud. The Python bridge adds a UTC receive timestamp, then sends the measurement to the authenticated Supabase Edge Function over HTTPS.

```text
HC-SR04 -> Arduino UNO R3 -> USB Serial -> Python bridge -> ingest-sensor-data -> eo_sensor_measurements
                                                                                  -> eo_obstacle_detections (when configured threshold is met)
```

The Arduino example uses placeholder identifiers (`EXO-ARDUINO-001`, `ROBOT-001`, `SENSOR-001`). Replace them with IDs provisioned for the deployment. The example has not been connected to physical hardware in this environment.

## Wiring

- HC-SR04 VCC -> Arduino 5V.
- HC-SR04 GND -> Arduino GND.
- HC-SR04 TRIG -> digital pin 9.
- HC-SR04 ECHO -> digital pin 10.

Use only a compatible 5V Arduino UNO R3 arrangement. Confirm the sensor wiring and voltage before powering hardware.

## Run the bridge

1. Apply the migration and deploy the Edge Function as described in `../../docs/BACKEND_IMPLEMENTATION.md`.
2. Install Python and PySerial: `python -m pip install -r hardware/python-bridge/requirements.txt`.
3. Set `EXCEPTIONOPS_INGEST_URL`, `EXCEPTIONOPS_SENSOR_INGEST_TOKEN`, and `EXCEPTIONOPS_SERIAL_PORT` in the local shell. The token must match the Supabase Function secret; do not commit it.
4. Upload the sketch, then run `python hardware/python-bridge/bridge.py`.

The bridge uses only the standard library and PySerial. It retries transient network failures up to five times for the current serial line, reconnects to the serial device, and does not log the bearer token or full measurements. Readings whose distance is outside the HC-SR04 operating range are sent and stored as `out_of_range`; they do not create obstacle candidates.

The Arduino has no real-time clock. Timestamping occurs in the Python bridge and is labelled `bridge`; it is a receive-time estimate, not a sensor clock measurement.

