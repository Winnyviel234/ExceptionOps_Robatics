// ExceptionOps HC-SR04 serial example for an Arduino UNO R3.
// Replace these example identifiers with the actual provisioned device IDs.
const char* DEVICE_ID = "EXO-ARDUINO-001";
const char* ROBOT_ID = "ROBOT-001";
const char* SENSOR_ID = "SENSOR-001";
const int TRIG_PIN = 9;
const int ECHO_PIN = 10;
const unsigned long SAMPLE_INTERVAL_MS = 1000;

unsigned long sequenceNumber = 0;
unsigned long lastSampleMs = 0;

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);
  Serial.begin(115200);
}

void loop() {
  const unsigned long now = millis();
  if (now - lastSampleMs < SAMPLE_INTERVAL_MS) return;
  lastSampleMs = now;

  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  const unsigned long duration = pulseIn(ECHO_PIN, HIGH, 30000UL);
  const float distanceCm = duration == 0 ? 0.0f : (duration * 0.0343f) / 2.0f;
  sequenceNumber++;

  Serial.print("{\"device_id\":\""); Serial.print(DEVICE_ID);
  Serial.print("\",\"robot_id\":\""); Serial.print(ROBOT_ID);
  Serial.print("\",\"sensor_id\":\""); Serial.print(SENSOR_ID);
  Serial.print("\",\"measurement_type\":\"ultrasonic_distance\"");
  Serial.print(",\"distance\":"); Serial.print(distanceCm, 2);
  Serial.print(",\"unit\":\"cm\",\"source\":\"hardware\"");
  Serial.print(",\"event_id\":\""); Serial.print(now); Serial.print("-"); Serial.print(sequenceNumber);
  Serial.print("\",\"uptime_ms\":"); Serial.print(now);
  Serial.println("}");
}

