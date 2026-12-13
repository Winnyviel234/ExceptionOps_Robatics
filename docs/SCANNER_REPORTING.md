# Carga y envío del escáner

## Comportamiento local

- El preview de cámara abre mientras TensorFlow.js/COCO-SSD se cargan en segundo plano. Se redujo la resolución de captura para limitar el trabajo inicial y se priorizan los scripts del detector.
- Para reducir detecciones débiles, COCO-SSD ahora usa un umbral mínimo de 0,50 (antes 0,40). El envío automático cubre todas las categorías detectadas (incluida persona) y todos los niveles de riesgo; espera tres cuadros asociados a la misma pista y confianza suavizada de al menos 0,55. La selección/reporte manual sigue disponible con la pista visual de dos cuadros. Es un filtro conservador, no una medición de precisión; no hay conjunto local etiquetado ni validación en cámara física.
- Se conserva `lite_mobilenet_v2` para priorizar respuesta y carga en equipos modestos. La documentación del modelo indica que `mobilenet_v2` ofrece mayor precisión de clasificación y que Lite es la variante más pequeña/rápida; cambiar a la variante más pesada requiere medir el tiempo en los teléfonos objetivo antes de adoptarla como predeterminada. [Documentación COCO-SSD de TensorFlow.js](https://github.com/tensorflow/tfjs-models/blob/master/coco-ssd/README.md)
- No se puede garantizar que el modelo completo cargue en menos de un segundo en una instalación fría: depende de descarga del CDN, caché, navegador/dispositivo y hardware. No hay pesos del modelo empaquetados localmente ni mediciones de tiempos por dispositivo. El botón permite enviar un reporte manual apenas la cámara produce el primer fotograma; no necesita esperar a la detección.
- El reporte manual acepta descripción opcional, foto de evidencia si Storage está disponible, y guarda prioridad baja sin inventar clase, confianza ni distancia.
- El modo laptop y el escáner Android nativo envían directamente al dashboard anfitrión. El escáner celular separado conserva el envío por pairing.
- El anfitrión confirma el reporte tras recibir el ID devuelto por la RPC y refrescar las incidencias. La UI navega a Incidents y muestra el resultado. Los errores vuelven al escáner y no se presentan como envío completado. El automático reintenta los reportes rechazados con el mismo ID, incluidos los de categoría Persona.
- La cola laptop/Android conserva el ID y los identificadores idempotentes tras un rechazo y vuelve a enviar el mismo reporte; el intervalo crece hasta 30 segundos y sigue reintentando, para recuperarse después de corregir el backend sin crear incidentes duplicados.
- Una falla al subir la imagen no bloquea el incidente: se guarda sin foto y se muestra el aviso. Si la RPC rechaza el incidente, el envío queda como fallo/reintento, no como éxito.
- Las detecciones críticas crean propuestas `High/Pending` cuando el backend admite metadatos. Las alertas son visuales por defecto y los avisos sonoros/vibratorios son opcionales; un administrador/supervisor confirma antes de generar alerta crítica.

## Pendiente para persistencia contra el backend real

El camino navegador → RPC ahora informa éxitos solo después de respuesta positiva, pero la compatibilidad de esquema del servidor es una dependencia. La auditoría del esquema incluido en la documentación encontró restricciones en `obstacles`, `alerts` y `robot_events` que no coinciden con los literales/campos de las RPC de las migraciones principales (por ejemplo `Scanner`/`Detected`, campos de evento obligatorios, longitudes de texto y `alerts.source`). La RPC puede fallar por estas restricciones incluso con un transporte correcto.

El SQLSTATE `23514` por sí solo no demuestra que haya actuado el guard de último administrador: también es el código para violaciones de checks como `ck_obstacles_source` o `ck_obstacles_status`. El frontend ahora solo muestra el aviso del último admin si el mensaje/detalle identifica esa protección; para los demás checks enseña el mensaje de la restricción del servidor.

Se añadió localmente `supabase/migrations/202612090001_scanner_insert_contract.sql`: acepta `Scanner`/`Detected` en los checks de obstáculos ya existentes y da defaults a los campos obligatorios `robot_events.event_id`/`metadata` que la RPC no envía. Su prueba de catálogo es `supabase/tests/scanner_insert_contract.sql` (4 aserciones). La migración no cambia tablas ni filas existentes, pero sigue pendiente de ejecución y validación SQL aislada. El servidor no queda corregido hasta aplicarla en el entorno QA/objetivo autorizado.

No conecté ni cambié Supabase ni apliqué SQL. Antes de afirmar persistencia integral en el entorno de la organización hay que aplicar y probar una migración correctiva forward-only contra una base desechable que use el esquema real; después, probar un reporte manual, uno automático y revisión crítica con una cuenta/robot de QA. Si esa migración no está aplicada en el entorno objetivo, el escáner debe mostrar el error concreto del servidor.

## Validación de esta modificación

- `npm test`: 147 aprobadas, 0 fallidas (incluye filtro de estabilidad/confianza para envío automático, traducción del error `23514` y reintentos idempotentes).
- `npm run build`: correcto.
- `npx cap sync android`: correcto; se verificó que el helper Android copiado contiene el nuevo umbral `0.5`.
- `gradlew :app:assembleDebug --no-daemon --offline`: `BUILD SUCCESSFUL`. APK actualizado en `android/app/build/outputs/apk/debug/app-debug.apk` (SHA-256 `FBF3485C10059D52CD340D9D19733597BEB8A09F9A3CF4CDB2BB67B1A1F85E5D`).
- No se midió la carga fría del detector ni se verificó cámara física, red, credenciales, RPC, Storage o persistencia remota.
