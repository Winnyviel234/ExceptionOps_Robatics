#!/usr/bin/env python3
"""Serial-to-Supabase bridge for the ExceptionOps HC-SR04 prototype."""

import json
import os
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

try:
    import serial
except ImportError as exc:
    raise SystemExit("PySerial no está instalado. Ejecuta: python -m pip install -r requirements.txt") from exc

ENDPOINT = os.environ.get("EXCEPTIONOPS_INGEST_URL", "").strip()
TOKEN = os.environ.get("EXCEPTIONOPS_SENSOR_INGEST_TOKEN", "")
PORT = os.environ.get("EXCEPTIONOPS_SERIAL_PORT", "COM3")
BAUD = int(os.environ.get("EXCEPTIONOPS_SERIAL_BAUD", "115200"))
SPOOL = Path(os.environ.get("EXCEPTIONOPS_SPOOL_PATH", str(Path(__file__).with_name("pending-measurements.jsonl"))))
MAX_RETRIES = 5
SPOOL_LOCK = threading.Lock()
STOP = threading.Event()


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def prepare_payload(raw_line):
    payload = json.loads(raw_line.decode("utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("La línea serial no es un objeto JSON.")
    payload["source"] = "hardware"
    payload.setdefault("timestamp", utc_now())
    payload.setdefault("timestamp_source", "bridge")
    if "event_id" not in payload and "uptime_ms" in payload:
        payload["event_id"] = str(payload["uptime_ms"])
    return payload


def post_reading(payload):
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    request = Request(
        ENDPOINT,
        data=body,
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
        method="POST",
    )
    for attempt in range(MAX_RETRIES):
        try:
            with urlopen(request, timeout=12) as response:
                result = json.loads(response.read().decode("utf-8"))
                return response.status, result
        except HTTPError as error:
            if error.code < 500:
                raise RuntimeError(f"El endpoint rechazó la lectura (HTTP {error.code}).") from None
            if attempt + 1 == MAX_RETRIES:
                raise RuntimeError(f"El endpoint no está disponible (HTTP {error.code}).") from None
        except (URLError, TimeoutError, OSError) as error:
            if attempt + 1 == MAX_RETRIES:
                raise RuntimeError("No se pudo comunicar con el endpoint de ingestión.") from error
        time.sleep(min(2 ** attempt, 16))
    raise RuntimeError("Se agotaron los reintentos de envío.")


def spool_payload(payload):
    SPOOL.parent.mkdir(parents=True, exist_ok=True)
    line = json.dumps(payload, separators=(",", ":")) + "\n"
    with SPOOL_LOCK, SPOOL.open("a", encoding="utf-8") as spool:
        spool.write(line)


def flush_spool():
    with SPOOL_LOCK:
        if not SPOOL.exists():
            return
        snapshot = SPOOL.read_text(encoding="utf-8")
    if not snapshot:
        SPOOL.unlink(missing_ok=True)
        return

    pending = []
    for line in snapshot.splitlines():
        try:
            payload = json.loads(line)
            status, result = post_reading(payload)
            print(f"Lectura en cola enviada; HTTP {status}; medida={result.get('measurement_id', 'n/a')}")
        except (json.JSONDecodeError, RuntimeError, ValueError) as error:
            print(f"Lectura en cola pendiente: {error}", file=sys.stderr)
            pending.append(line + "\n")

    with SPOOL_LOCK:
        current = SPOOL.read_text(encoding="utf-8") if SPOOL.exists() else ""
        appended = current[len(snapshot):] if current.startswith(snapshot) else current
        remaining = "".join(pending) + appended
        if remaining:
            temporary = SPOOL.with_suffix(SPOOL.suffix + ".tmp")
            temporary.write_text(remaining, encoding="utf-8")
            os.replace(temporary, SPOOL)
        else:
            SPOOL.unlink(missing_ok=True)


def uploader_worker():
    while not STOP.is_set():
        try:
            flush_spool()
        except (OSError, RuntimeError) as error:
            print(f"No se pudo procesar la cola local: {error}", file=sys.stderr)
        STOP.wait(2)


def main():
    if not ENDPOINT.startswith("https://"):
        raise SystemExit("Define EXCEPTIONOPS_INGEST_URL con el endpoint HTTPS de Supabase.")
    if not TOKEN:
        raise SystemExit("Define EXCEPTIONOPS_SENSOR_INGEST_TOKEN en el entorno del puente.")

    threading.Thread(target=uploader_worker, name="sensor-uploader", daemon=True).start()
    print(f"Conectando al puerto serial {PORT} a {BAUD} baudios.")
    while not STOP.is_set():
        try:
            with serial.Serial(PORT, BAUD, timeout=1) as device:
                print("Arduino conectado; guardando lecturas en cola local.")
                while not STOP.is_set():
                    raw_line = device.readline().strip()
                    if not raw_line:
                        continue
                    try:
                        payload = prepare_payload(raw_line)
                        spool_payload(payload)
                    except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as error:
                        print(f"Línea serial inválida descartada: {error}", file=sys.stderr)
        except serial.SerialException as error:
            print(f"Puerto serial no disponible: {error}. Reintentando en 3 s.", file=sys.stderr)
            STOP.wait(3)
        except KeyboardInterrupt:
            STOP.set()
    print("Puente detenido; las lecturas no enviadas permanecen en la cola local.")


if __name__ == "__main__":
    main()
