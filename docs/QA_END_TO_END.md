# Aceptación de escáner y flujos del dashboard

## Límite de ejecución

No se ha ejecutado una prueba de escritura en Supabase con una cuenta de usuario ni se ha usado una cámara física desde esta sesión. La compilación no sustituye esa validación. Para no tocar la cuenta administradora ni los registros existentes, usa una cuenta técnica independiente y un robot marcado para pruebas.

## Preparación

1. Registra una cuenta con un correo al que tengas acceso.
2. Confirma/activa esa cuenta desde el dashboard administrador y luego cierra la sesión administradora.
3. Inicia sesión con la cuenta técnica. Usa un robot ya dedicado a QA o registra uno con identificador `QA-...`; no reutilices un robot operativo.
4. Usa laptop en `localhost`/HTTPS y Android con el APK de depuración. Permite acceso a cámara.
5. Anota el estado inicial de Incidents, Operations Data, Events Timeline, Alerts y asignaciones; no borres los registros previos.

## Prueba integrada

| Caso | Acción | Resultado esperado |
|---|---|---|
| Cámara | Abrir Escáner en laptop y seleccionar la webcam integrada/USB | Se muestra video y detector; cambiar de cámara actualiza el video sin congelar la vista. |
| Categoría | Mostrar primero una persona y luego objetos cotidianos | La interfaz reporta solo **Persona** u **Objeto**. La persona sola no se envía automáticamente como obstáculo. |
| Reporte | Permitir una detección estable de caja/libro y esperar el envío | Un único incidente, obstáculo y evento para ese reporte/robot; el escáner recibe confirmación y no crea duplicados al reintentar. |
| Evidencia | Abrir la tarjeta del incidente | La foto aparece solo al abrir la tarjeta; Storage entrega una URL firmada, no un enlace público permanente. |
| Secciones enlazadas | Revisar Incidents, Operations Data y Events Timeline | Los registros se refieren al mismo incidente, robot y hora. Navegar desde el evento/obstáculo abre el incidente correspondiente. |
| Prioridad no crítica | Repetir con caja/libros/zapato en condiciones ordinarias | Se clasifica según el análisis actual; una categoría cotidiana no debe producir por sí sola una alerta roja. |
| Candidata crítica | En entorno de prueba, enviar una detección cuyo cliente proponga `Critical` | Se guarda como `High` con revisión `Pending`; no se crea alerta crítica. Admin/supervisor ve las acciones de revisión. |
| Cliente antiguo sin metadatos | Enviar desde una versión del escáner sin `detectionMetadata` una propuesta `Critical` | La app guarda el incidente como `High`, añade al análisis que es una propuesta crítica para revisión manual y no genera alerta crítica por la RPC heredada. |
| Revisión descartada | Supervisor descarta una candidata | El incidente permanece `High`, queda `Rejected` con revisor/hora y no se crea alerta crítica. |
| Revisión confirmada | Supervisor confirma una candidata | Prioridad cambia a `Critical`, se registra revisor/hora, y se crea alerta y evento críticos enlazados. Repetir la RPC no crea otra alerta/evento. |
| RPC antigua | En una base QA con `202612050002` aplicada, invocar la firma histórica del RPC | La firma anterior sigue disponible; si recibe `Critical`, lo guarda como candidato `High/Pending`, sin alerta directa. |
| Escalada directa | Como técnico, intentar insertar alerta/evento crítico de escáner o llamar la RPC de revisión | RLS/RPC lo rechaza; el técnico no puede confirmar criticidad. |
| Asignación | Desde una cuenta con permiso, asignar un incidente de QA al técnico de prueba | Aparece notificación en la cuenta asignada; la bandeja muestra incidente y asignador y al abrirla lleva al incidente. |
| Directorio de supervisor | Como supervisor, abrir una asignación con `202612050003` aplicada en QA | El selector lista técnicos activos y excluye perfiles inactivos/otros roles; los demás perfiles siguen fuera de su lectura directa. |
| Historial | Cambiar estado de un obstáculo de QA | El nuevo estado y su entrada de historial se ven después de recargar. |
| Alertas | Reconocer/resolver solo una alerta de QA existente | Cambia su estado y el dashboard mantiene el incidente asociado. |
| Android | Instalar el APK, abrir Escáner y enviar un objeto de prueba | Permiso de cámara concedido, cámara trasera activa, se guarda el conjunto de registros y las secciones muestran los datos al refrescar. No se pide vincular otro celular. |

## Medición de detección

Para cada objeto, registra distancia medida con cinta (1, 2, 5 y 10 m), etiqueta correcta, distancia estimada, confianza, prioridad, iluminación y resultado del guardado. Repite con fondo despejado/concurrido y al menos dos teléfonos/laptops. Esto mide el prototipo actual; no certifica seguridad industrial ni garantiza detección a larga distancia. El modelo actual no cubre de forma fiable taladros y maquinaria pesada.

## Cierre seguro

- No borres datos históricos ni uses una cuenta administradora como sujeto de prueba.
- Marca y resuelve los incidentes de QA; conserva sus registros como auditoría salvo que el administrador del proyecto decida una política de retención.
- Si falla, guarda una captura del mensaje y la hora; reporta qué dispositivo, navegador, distancia medida, robot de QA y sección estaba abierta. No compartas contraseñas, API keys, access tokens ni datos sensibles.

## Verificaciones automatizadas locales — 2026-12-05

Se añadieron pruebas sintéticas en `tests/backend/scanner-detection.test.mjs` para:

- Igualdad de umbral y límite entre Worker y fallback.
- Parseo del script y carga del helper del escáner.
- Preservación de la etiqueta COCO y categoría visual separada.
- Eliminación de cajas duplicadas del mismo tipo en un fotograma.
- Suavizado de confianza, asociación temporal y separación de persona/objeto.
- Normalización del bbox usando las dimensiones del fotograma completo.
- Deduplicación temporal con expiración.
- Compatibilidad de reportes anteriores sin metadatos y adición nullable al esquema.
- Propuesta `Critical` a estado candidato y revisión autorizada en servidor.
- Sondeo de asignaciones pausado en segundo plano y refresco al volver a primer plano.
- Presencia de preconexión a jsDelivr para el inicio de descarga del modelo (no equivale a una medición de rendimiento).
- Prevención de que la regla horizontal para tablets estire la barra fija inferior de teléfonos pequeños.

Resultado local más reciente: `npm test` — **139 aprobadas, 0 fallidas**; `npx ng build` — **correcto**; `npx cap sync android` — **correcto**; `gradlew assembleDebug --no-daemon` — **BUILD SUCCESSFUL, 90 tareas**. Se inspeccionó el APK y contiene el bundle responsivo más reciente, el escáner, COCO helper, `applicationId` `com.exceptionops.robotics` y el nombre visible `ExceptionOps Robotics`. No se ejecutaron pruebas con cámara física ni imágenes etiquetadas; estos resultados no prueban precisión de detección ni latencia real.

El polling de notificaciones de asignación mantiene su intervalo de 12 segundos con la página visible, se detiene cuando el documento está oculto y solicita una actualización al regresar a primer plano. La prueba automatizada solo verifica este contrato del frontend; falta observar el comportamiento en navegador/dispositivo real.

Prueba de servidor local: `npm start` mantuvo el servidor en `http://localhost:4200`; `/login` y `/assets/scanner.html` devolvieron HTTP 200 y el documento Angular incluyó `<eo-root>`.

Para probar persistencia de metadatos, revisión de criticidad, selector de técnicos y privacidad de asignaciones en Supabase, primero se requiere revisar y aplicar manualmente, en orden, `supabase/migrations/202612050001_scanner_detection_metadata.sql`, `supabase/migrations/202612050002_scanner_critical_review.sql`, `supabase/migrations/202612050003_supervisor_technician_directory.sql` y `supabase/migrations/202612050004_assignment_read_scope.sql` al entorno de prueba. Esta revisión no las ejecutó. No usar producción para la aceptación funcional.

Las pruebas de catálogo `supabase/tests/scanner_critical_review.sql`, `supabase/tests/supervisor_technician_directory.sql` y `supabase/tests/assignment_read_scope.sql` verifican RPC, grants, RLS y límites de visibilidad de asignaciones. En un proyecto local desechable con Docker, ejecútalas con `npx supabase test db` después de aplicar las migraciones. Son pruebas de contrato del esquema; no sustituyen una prueba funcional con usuarios, cámara ni registros de incidente.

El APK debug de esta actualización quedó en `android/app/build/outputs/apk/debug/app-debug.apk` (32,246,810 bytes). Falta instalarlo y probar permisos, cámara, acceso y persistencia en un teléfono real.

`adb devices -l` no mostró ningún dispositivo conectado durante esta revisión. La prueba de instalación del APK sigue pendiente.

## Validación manual que queda a cargo del proyecto

Estas comprobaciones son de aceptación física/de usuario y no se contabilizan como trabajo de implementación pendiente:

1. **Web y responsive:** abrir `npm start` y revisar login, dashboard, robot fleet, incidentes, bandeja y escáner en una laptop, una tablet y un teléfono (vertical y horizontal). Confirmar que no haya contenido cortado ni desbordamiento horizontal.
2. **Cámara laptop:** permitir cámara integrada, detener/reiniciar escáner y repetir con webcam USB si se dispone de una. Confirmar que el video y las detecciones continúen fluidos.
3. **Reporte:** detectar un objeto de prueba y comprobar que se crean incidente, obstáculo y evento, que la foto solo se vea al abrir el incidente y que los enlaces entre secciones coincidan.
4. **Criticidad:** una propuesta `Critical` debe quedar en `High/Pending` sin alerta crítica. Solo después de que un admin/supervisor la revise y confirme puede aparecer la alerta crítica.
5. **Android:** instalar el APK debug, permitir cámara y repetir la detección/reporte. Confirmar que el retorno desde el escáner, el guardado y las secciones asociadas funcionan.
6. **Asignaciones:** con una cuenta técnica y robot de QA, asignar un incidente y confirmar que la bandeja del técnico lo recibe. No usar la cuenta admin como sujeto de prueba.

Detección y distancia son aproximadas; esta prueba no certifica un sistema de seguridad industrial.

Las pruebas SQL automatizadas de catálogo no se ejecutaron: Docker Desktop no levantó el motor en esta sesión. No se hicieron cambios remotos ni se aplicaron migraciones.

## Límite entre el código local y Supabase

La versión remota comunicada solo tiene migraciones hasta `202612030001`; esa versión todavía admite generar una alerta crítica sin la revisión humana nueva. No uses una cuenta real para probar esa ruta. El frontend local exige las migraciones `202612050001` y `202612050002` para guardar metadatos y revisar la candidata; las cuentas supervisoras también necesitan `202612050003` y `202612050004` para el directorio/lectura de asignaciones. Si faltan, se muestran errores específicos. Las cuatro migraciones requieren revisión y ensayo en una base desechable de QA; no se ejecutaron aquí. El Docker Engine local no quedó disponible y no hay `psql`, por lo que no se validó su ejecución SQL.
