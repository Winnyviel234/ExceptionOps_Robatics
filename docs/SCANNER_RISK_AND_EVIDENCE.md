# Detector del escáner y evidencia de incidentes

## Qué evalúa

El escáner ejecuta COCO-SSD en el navegador. Usa el modelo ligero Lite MobileNetV2 en un Web Worker cuando está disponible y permite el backend CPU como respaldo; procesa fotogramas de hasta 640 px, con un umbral de detección de 0.40. La cámara se muestra mientras el modelo termina de cargar en segundo plano. La cámara solicita 1280 × 720 y conserva el selector de webcams. En pantalla, toda clase distinta de persona se agrupa como **Objeto**; las clases internas solo alimentan las reglas de riesgo.

La evaluación local sigue siendo una regla visual preliminar, no una certificación de seguridad. Una detección de automóvil, camión, autobús, tren o motocicleta puede proponer prioridad crítica si también ve una persona cerca, la distancia estimada es menor de 3.5 m y la confianza supera 45 %. En el código local, esa propuesta se convierte en un incidente de atención alta pendiente y no crea una alerta crítica hasta que admin/supervisor confirme. Esto solo queda activo en un entorno Supabase cuando se aplican allí `202612050001` y `202612050002`. La versión remota comunicada aún tiene la función anterior, que puede crear la alerta crítica directamente. El servidor valida el permiso y la secuencia nueva, pero no puede certificar por sí mismo una escena enviada por el navegador.

El envío automático queda activado por defecto y recuerda la preferencia local. Envía una sola vez cada objeto estable que confirme el detector; una persona sola no se reporta como obstáculo. Los reportes de laptop esperan confirmación de guardado y reintentan con el mismo identificador para evitar duplicados. El control de avisos reproduce un tono suave para una propuesta pendiente; no la presenta como alerta crítica confirmada.

## Límites del modelo

COCO-SSD clasifica 80 categorías cotidianas. No reconoce de forma fiable taladros, maquinaria industrial ni todas las cajas o zapatos. Una cámara monocular tampoco obtiene distancia física exacta ni puede conocer la zona donde normalmente trabaja una persona o confirmar que una máquina está en movimiento. La estimación de rango depende del tamaño típico de la categoría y de la calibración, por lo que los resultados lejanos son especialmente aproximados. No se debe usar como único sistema de prevención de accidentes.

Para reconocer maquinaria, cajas y herramientas con más precisión hace falta integrar y validar un modelo especializado entrenado con esas clases y con datos del entorno real. Una IA de visión alojada también requeriría un proveedor, credenciales guardadas en un backend y una decisión de privacidad; no se envían imágenes a terceros desde este prototipo.

## Fotografías privadas

Cada reporte de la webcam incluye una captura JPEG comprimida (máximo 700 KB). La app la sube al bucket privado `incident-evidence`, guarda solo su ruta en `public.incidents.evidence_path` y solicita una URL firmada de 60 segundos cuando se pulsa **Ver foto** en el incidente. La migración `202612020002_incident_evidence.sql` agrega la columna, bucket privado y políticas para usuarios autenticados con perfil activo. No elimina ni reescribe incidentes existentes.

El usuario confirmó que `202612020002_incident_evidence.sql` ya estaba aplicado en el proyecto remoto. También confirmó que `202612030001_scanner_report_bundle.sql` se aplicó el 2026-12-03. Las migraciones locales `202612050001` y `202612050002` preparan los metadatos y la revisión humana, respectivamente; no están aplicadas en remoto. No las ejecutes en producción como parte de esta revisión.

La migración y la compilación están confirmadas; el recorrido con cámara, almacenamiento, RLS y lectura en cada sección del dashboard todavía requiere una sesión técnica de prueba y un dispositivo real. Las estimaciones de distancia/riesgo son aproximadas y no deben usarse como única medida de prevención.
