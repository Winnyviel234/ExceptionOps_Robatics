# Estado de preparación del proyecto

**Actualizado:** 2026-12-05. Lee también `KNOWN_LIMITATIONS.md` para dependencias externas y `QA_END_TO_END.md` para los pasos de aceptación con usuario/cámara.

| Área | Estado | Evidencia / siguiente paso |
|---|---|---|
| Angular + Ionic + Supabase | Implementado localmente | `npm test`: 139 aprobadas. Angular build, Capacitor sync y APK debug se completaron en la revisión actual. |
| Integridad de usuario/admin | Migrada según el estado comunicado | Migraciones `202612010001` y `202612020001` figuran aplicadas en la salida CLI proporcionada por el usuario. No volver a aplicarlas. |
| Flujo scanner → incidente remoto | Reporte básico aplicado; revisión crítica local pendiente | `202612030001_scanner_report_bundle.sql` está aplicado según el usuario y todavía permite alertas críticas directas. El criterio acordado es guardar una propuesta crítica como candidata `High/Pending` para revisión humana; `202612050001` y `202612050002` preparan ese flujo, pero no están aplicadas ni validadas remotamente. |
| Edge Function `manage-user` | Activa, según lista remota proporcionada | No hace falta volver a desplegar para esta etapa. |
| Pairing scanner | Fuera del flujo de laptop/Android vigente | El APK abre Escáner en el propio dispositivo. No depende de **Vincular celular**. |
| Arduino / `ingest-sensor-data` | Pausado por decisión del usuario | No configurar token ni desplegar esa integración. |
| Detector | Parcial/experimental | COCO-SSD agrupa salida en Persona/Objeto; falta medición con cámaras, distancias y entorno real. No es safety-certified. |
| SMTP y plantillas | Plantillas locales listas; envío remoto pendiente | Hace falta dominio verificado, cuenta SMTP y activar ajustes en el panel de Supabase. Ver `SMTP_Y_PLANTILLAS.md`. |
| Passkeys web | Código listo; activación remota pendiente | Requiere RP ID/orígenes del dominio final y toggle en Supabase. API experimental. |
| Passkeys Android | Sin validación nativa | Requiere dominio, certificado de firma elegido y prueba/posible integración con Credential Manager. |
| Notificaciones/asignaciones | Implementado en frontend; E2E pendiente | Validar asignación a un técnico de prueba y lectura de la bandeja con `QA_END_TO_END.md`. |
| APK depuración | Compilado y verificado | APK: `android/app/build/outputs/apk/debug/app-debug.apk` (32,246,810 bytes). Se verificó el identificador, nombre, bundle responsivo y archivos del escáner. Falta instalarlo y probarlo en un teléfono real; no hay APK release firmado. |
| Prueba de datos remotos | Pendiente | Ejecutar con una cuenta técnica y robot de QA; no usar/modificar la cuenta admin ni datos operativos. |

## Verificación previa registrada

- En la revisión inicial se reportaron 113 pruebas; ese conteo quedó obsoleto. La ejecución actual más reciente es `npm test`: 139 aprobadas, 0 fallidas.
- `npx ngc -p tsconfig.app.json --noEmit`: correcto.
- `npm run build`: correcto; salida en `dist/exceptionops-robotics`.
- `npx cap sync android`: correcto.
- `android/gradlew.bat -p android :app:assembleDebug --no-daemon --offline --console=plain`: `BUILD SUCCESSFUL`.
- El usuario confirmó `npx supabase db push --remote` exitoso para `202612030001_scanner_report_bundle.sql`.
- No se escribieron filas de prueba en Supabase desde esta revisión.

## Actualización — 2026-12-05

| Área | Estado | Evidencia / siguiente paso |
|---|---|---|
| Detector local | Mejoras locales implementadas, sin afirmar mayor precisión | Worker y fallback comparten `maxBoxes=12` y `minScore=0.40`; etiqueta COCO y categoría visual separadas; confianza suavizada; NMS y asociación temporal; deduplicación por robot. Requiere prueba con imágenes etiquetadas para medir precisión. |
| Metadatos de detección | Preparados localmente | Los nuevos reportes incluyen ID, clase original, categoría, confianza, hora, bbox normalizado, dimensiones y distancia marcada como estimación. Se guardan en `incidents.detection_metadata` cuando se aplique la nueva migración al entorno objetivo. |
| Migración `202612050001` | Local, pendiente de revisión/aplicación | Añade columna nullable y una sobrecarga de la RPC. No modifica filas históricas y mantiene la firma anterior. No se ejecutó en Supabase. |
| Pruebas de detector, revisión crítica, asignaciones y responsive | Pasaron pruebas automatizadas | `npm test`: 139 aprobadas, 0 fallidas. Incluyen contratos estáticos del directorio de técnicos, privacidad de asignaciones, polling en segundo plano, preconexión CDN, flujo de revisión crítica y prevención de la barra lateral extendida en móviles horizontales; no prueban SQL en PostgreSQL, cámara real ni calidad de reconocimiento. |
| Build web | Correcto | `npx ng build`; helper `scanner-detection.js` y `scanner.html` están en `dist/exceptionops-robotics/browser/assets/`. |
| Servidor de desarrollo | Verificado en `localhost:4200` | `npm start` ahora usa un launcher multiplataforma que limita Angular a un worker; `/login` y `/assets/scanner.html` respondieron HTTP 200. |
| Directorio de técnicos | Preparado localmente para asignaciones de supervisor | `202612050003_supervisor_technician_directory.sql` expone solo técnicos activos a admin/supervisor; el RLS general de perfiles sigue self/admin. No está aplicado en Supabase. |
| Estado Git | Sin baseline verificable | La carpeta `.git` existe, pero la rama `main` no tiene commits y `git ls-files` devuelve cero. Todos los archivos aparecen sin seguimiento. No se creó commit ni se alteró el índice. |
| APK Android tras estos cambios | Compilado | Se ejecutaron `npx cap sync android` y `gradlew assembleDebug` después del arreglo del directorio de técnicos; build exitoso. Falta instalar y probar en un dispositivo. |
| Prioridad crítica | Código/migraciones locales preparados; pendiente de aplicar en entorno de prueba | Criterio acordado: una propuesta `Critical` queda como candidata pendiente de revisión humana; no se recalcula ni certifica el peligro en el servidor. La RPC guarda `High` + `risk_review_status=Pending`; admin/supervisor puede confirmar y entonces se emite la alerta crítica. Las políticas locales cierran inserts directos del cliente. No se despliega. |

No se contactó Supabase, no se aplicaron migraciones y no se escribieron datos remotos durante esta actualización. `202612050001`–`202612050004` son migraciones locales; deben revisarse y probarse en una base de QA antes de cualquier despliegue. No ejecutar `db push` en producción como parte de esta etapa.

## Verificación de continuación — 2026-12-05

- `npm test`: 139 aprobadas, 0 fallidas; proceso finalizó con código 0 (verificación repetida el 5 de diciembre de 2026).
- La prueba `la prioridad crítica cliente se guarda como candidata hasta revisión de supervisor` verifica estáticamente que la RPC difiere la alerta hasta que admin/supervisor confirme.
- Se prepararon pruebas SQL de catálogo para la revisión crítica (12 aserciones), el directorio de técnicos (8) y privacidad de asignaciones (8, incluye búsqueda de políticas adicionales), para correr en QA mediante `npx supabase test db`; siguen sin ejecución porque no hay PostgreSQL local y Docker no está disponible desde esta sesión.
- No se contactó Supabase. Se prepararon localmente la migración RLS `202612050004` y sus pruebas; el estado remoto descrito arriba se basa en la salida CLI que compartió el usuario. Las migraciones `202612050001`–`202612050004` siguen locales.
- `202612050004_assignment_read_scope.sql` habilita RLS, limita la lectura a asignaciones propias de técnicos activos y conserva la política de escritura admin/supervisor; requiere validación SQL en QA antes de despliegue.
- El polling de asignaciones se pausa con la pestaña oculta y refresca una vez al volver a primer plano; se conserva el intervalo de 12 segundos mientras está visible.
- El documento del escáner preconecta a jsDelivr antes de descargar TensorFlow.js/COCO-SSD. Es una optimización de conexión; falta medir el tiempo real de inicio en redes y cámaras de distintos dispositivos.
- `npm run build`: correcto; `npx cap sync android`: correcto y el asset actualizado quedó copiado a `android/app/src/main/assets/public/assets/scanner.html`.
- `assembleDebug --offline`: `BUILD SUCCESSFUL`, 90 tareas (3 ejecutadas, 87 up-to-date). El APK debug resultante se verificó como ZIP: contiene `assets/public/assets/scanner.html` con la preconexión a jsDelivr y `assets/public/assets/scanner-detection.js`.
- Decisión confirmada para criticidad: no se acepta una clasificación crítica del navegador como veredicto ni se pretende certificar la escena con esos datos. Se conserva como `High/Pending`; un admin/supervisor debe revisarla antes de crear alerta crítica. La implementación sigue local y requiere QA SQL antes de desplegar.
- Si un escáner antiguo propone `Critical` sin metadatos, el cliente lo guarda como `High`, anota que requiere revisión manual y evita la alerta crítica de la RPC heredada. Los reportes no críticos mantienen el camino de compatibilidad.

## Responsive móvil — verificación de continuación

- `src/app/app.component.css` limita el ajuste landscape de pantalla baja a 641–900 px, para que no reubique la barra inferior fija de teléfonos de hasta 640 px.
- `npm test`: 139 aprobadas, 0 fallidas. La nueva prueba comprueba la cascada CSS, pero no sustituye una comprobación visual en dispositivos reales.
- `npx ng build`: completó la generación web y produjo un bundle que contiene el breakpoint corregido.
- La primera tentativa de `npx cap sync android` falló antes de instalar las dependencias locales. Después se ejecutó `npm ci --no-audit --no-fund` desde `package-lock.json` (930 paquetes, sin editar los manifiestos), y `npx cap sync android` terminó correctamente.
- `npx ng build`: correcto. `npx cap sync android`: correcto. `gradlew assembleDebug --no-daemon`: `BUILD SUCCESSFUL`, 90 tareas (52 ejecutadas, 38 up-to-date).
- Se inspeccionó `android/app/build/outputs/apk/debug/app-debug.apk`: contiene el bundle que referencia `index.html` (`main-C72V3P7A.js`), el breakpoint 641–900 px, `assets/public/assets/scanner.html` y `scanner-detection.js`; el `capacitor.config.json` empaquetado contiene `com.exceptionops.robotics` y `ExceptionOps Robotics`.
- La prueba visual responsive continúa pendiente: el navegador de la sesión recibió interacción manual, por lo que se dejó de controlar para evitar interferir.
- Las pruebas SQL de catálogo siguen pendientes. Docker Desktop se intentó iniciar, pero el motor Linux no creó el endpoint `dockerDesktopLinuxEngine`; `npx supabase test db` no se ejecutó. No se contactó Supabase remoto ni se aplicó migración.

## Verificación local — 2026-12-08

- Alcance: proyecto principal `ExceptionOps-Robotics`. No se modificaron `ExceptionOps-Robotics-local` ni `ExceptionOps-Robotics-sqltests`; no se contactó Supabase remoto y no se tocaron contenedores.
- Se comparó la copia `ExceptionOps-Robotics-sqltests`: los archivos principales del escáner, servicio de datos y migraciones `202612050001`–`202612050004` coinciden. La prueba `scanner-detection.test.mjs` difiere, así que se ejecutó la suite actual del proyecto principal. La documentación de esa copia registra 139 pruebas previas aprobadas, pero indica que las pruebas SQL PostgreSQL nunca se ejecutaron; no se presentó ese resultado como validación SQL.
- La copia también contiene un baseline de esquema, un setup de Storage y la migración `202612060001_scanner_schema_contract_compatibility.sql`, ausentes en el proyecto principal. Su informe las deja pendientes de validación PostgreSQL. El proyecto principal sigue asumiendo que las tablas operativas ya existen; no se copiaron cambios SQL de la otra carpeta sin una prueba de esquema aislada.
- `npm ci --no-audit --no-fund`: instaló 930 paquetes desde el lockfile local. npm informó cuatro paquetes con scripts de instalación opcionales no autorizados; aun así, las pruebas y la compilación web terminaron correctamente.
- `npm test`: **139 aprobadas, 0 fallidas**.
- `npm run build`: **correcto**; generó `dist/exceptionops-robotics` (bundle inicial 1.14 MB, 268.34 kB de transferencia estimada). El script sincronizó la configuración local; no se imprimieron valores de `.env`.
- `npx cap sync android`: **correcto**; copió el bundle actual y actualizó los plugins de Android.
- `assembleDebug --offline`: falló porque faltaban en la caché Gradle `com.android.tools.build:gradle:9.4.1` y `com.google.gms:google-services:4.5.0`. El reintento en línea terminó con **BUILD SUCCESSFUL** (68 tareas, 7 min 8 s).
- Se inspeccionó `android/app/build/outputs/apk/debug/app-debug.apk` (**31,925,974 bytes**): contiene `assets/public/assets/scanner.html`, `scanner-detection.js` y el bundle Angular; la configuración empaquetada declara el ID `com.exceptionops.robotics` y el nombre `ExceptionOps Robotics`.
- `adb devices -l`: no detectó dispositivos. No se instaló el APK ni se probaron permisos/cámara físicos.
- Revisión estática: el escáner usa COCO-SSD Lite MobileNet V2, valida/filtra predicciones, sigue detecciones, suaviza confianza y deduplica reportes; el reporte crea incidente/obstáculo/evento por RPC transaccional. La distancia monocular sigue siendo aproximada y la clasificación no se midió con imágenes etiquetadas. No se cambió el modelo ni se afirma una mejora de precisión sin datos de evaluación.
- Las migraciones `202612050001`–`202612050004` y sus contratos SQL requieren ejecución PostgreSQL aislada antes de cualquier despliegue; no se repitieron ni se aplicaron migraciones. La copia de pruebas no contiene un resultado aprobado de `supabase test db`.
- Pendientes estructurales observados: la raíz Git no tiene commits ni archivos indexados; el esquema operativo de producción no forma parte de este proyecto principal; y las operaciones UI que actualizan estado y escriben historial/auditoría en solicitudes separadas pueden dejar datos parciales si falla la segunda solicitud. No se pudo reproducir este último caso sin un backend de prueba, por lo que no se cambió esa lógica.
- Gradle avisó que se usan funciones obsoletas que no serán compatibles con Gradle 10. El APK debug sí se generó correctamente; no se preparó un APK release firmado.

## Estado de validación SQL — 2026-12-08

- Revisé los cinco archivos SQL de `ExceptionOps-Robotics-sqltests`: sus planes suman **41 aserciones** (`6 + 8 + 12 + 7 + 8`). Ese total acredita el tamaño del plan, no que las aserciones hayan pasado.
- No encontré una salida TAP/`supabase test db` con 41 aprobadas en la copia ni en el historial de la revisión SQL anterior. Los informes de la copia dicen que esa ejecución no ocurrió; el historial registra que Docker fue denegado antes de iniciar el stack. En esta sesión, `docker info` tampoco pudo abrir `dockerDesktopLinuxEngine` y `psql` no está instalado. No afirmo que las 41 hayan pasado ni que hayan fallado.
- Comparación de migraciones: el proyecto principal tiene 12 archivos. Solo `202612050001`–`202612050004` existen con el mismo nombre y hash en `sqltests`. La copia añade un baseline y `202612030002_local_storage_bucket.sql`, pero su `202612030001_exceptionops_schema_baseline.sql` es distinto de `202612030001_scanner_report_bundle.sql` del principal; también añade `202612060001_scanner_schema_contract_compatibility.sql`, ausente del principal.
- Aserciones SQL preparadas que tocan efectos presentes en el principal: `admin_integrity.sql` (6; efecto de integridad de `202612010001`), `scanner_critical_review.sql` (12; `202612050001`–`002`), `supervisor_technician_directory.sql` (8; `202612050003`) y `assignment_read_scope.sql` (8; `202612050004`). Los archivos de migración `202612050001`–`004` coinciden exactamente, pero no hay resultado de ejecución aislada verificable. El test de admin requiere un perfil ficticio administrador activo.
- No hay un test SQL ajustado al contrato exacto de estas siete migraciones del principal: `202611230001_sensor_ingestion.sql`, `202611270001_demo_requests.sql`, `202611290001_user_registration_access.sql`, `202611290002_admin_user_actions.sql`, `202612020001_mobile_scanner_pairing.sql`, `202612020002_incident_evidence.sql` y `202612030001_scanner_report_bundle.sql`. `storage_evidence.sql` (7) comprueba parte del bucket/políticas de `202612020002`, pero espera además una política UPDATE que solo aparece en `202612030002_local_storage_bucket.sql` de la copia; no es una prueba transferible tal cual.
- Por tanto, el resultado verificable es: **41 aserciones definidas; 0 resultados de ejecución conservados/verificables en las fuentes revisadas; 7 migraciones del principal sin test SQL correspondiente; 5 migraciones con cobertura por aserciones, pero sin recibo de ejecución aislada**. No inicié Docker, no ejecuté SQL ni migraciones y no contacté ningún Supabase remoto. No creé pruebas nuevas porque no hay un PostgreSQL aislado accesible para validarlas y el principal no incluye un baseline de esquema.

## Preparación para validación SQL aislada — 2026-12-08

- Se añadieron pruebas pgTAP de catálogo para las siete migraciones del principal que antes no tenían archivo correspondiente: sensor ingestion (10), demo requests (8), registro/acceso (10), acciones admin (8), pairing (10), evidencia de incidentes (7) y bundle de reporte (10). `admin_integrity.sql` se convirtió de bloque con avisos a prueba TAP (6). Total preparado en los 11 archivos: **97 aserciones planificadas; ninguna ejecutada**.
- `incident_evidence.sql` comprueba la existencia real de `incidents.evidence_path` en catálogo, además de revisar políticas y bucket. La prueba y sus fixtures siguen sin ejecución PostgreSQL.
- Se documentó el procedimiento requerido en `docs/SQL_VALIDATION_PLAN.md`. La comparación mantiene las 12 migraciones originales del principal como única cadena: no incluye el baseline ni las migraciones extra de `sqltests`.
- Docker Desktop está instalado, pero en esta sesión `docker version` no encuentra un servidor y el pipe `dockerDesktopLinuxEngine` no está disponible. El cliente Docker 29.9.2 y Supabase CLI 3.4.0 están presentes; `psql` y `pg_config` no están en PATH. No se modificó configuración. En una fase anterior se intentó iniciar Docker Desktop, sin que apareciera el motor Linux.
- Para que una ejecución represente el esquema principal falta un volcado autorizado, solo de esquema y sin filas reales, del `public` operacional previo a migraciones. El principal no lo contiene. Las tablas asumidas por las migraciones no deben inventarse ni reemplazarse por el baseline alternativo de `sqltests`.
- No se ejecutaron las 12 migraciones, `supabase test db` ni SQL manual; por tanto no hay conteo TAP real de aprobadas/fallidas. Bloquean la ejecución tanto el motor local no disponible como el esquema previo ausente. No hubo conexión remota ni cambios a las migraciones originales, copias adicionales u Odoo.

### Corrección del reporte manual — 2026-12-09

- El usuario confirmó el error concreto: `23514` por `ck_obstacles_source`. Añadí al proyecto principal una migración forward-only nueva `202612090001_scanner_insert_contract.sql`, sin modificar ninguna migración original: permite `Scanner` en el check existente, añade `Detected` al check de estado y establece defaults para `robot_events.event_id`/`metadata`, que la RPC omite aunque las columnas sean NOT NULL.
- Añadí `supabase/tests/scanner_insert_contract.sql` con 4 aserciones de catálogo. La comprobación estática de todos los archivos TAP debe contarlos junto a las anteriores: **101 aserciones planeadas, no ejecutadas**.
- `npm test`: **145 aprobadas, 0 fallidas**. No se ejecutó SQL: para confirmar la migración todavía se necesita el esquema base real y un PostgreSQL aislado. El servidor objetivo seguirá devolviendo el mismo error hasta aplicar la migración en un QA autorizado; no hice conexión ni aplicación remota.
- Tras añadir reintentos automáticos idempotentes de reportes pendientes: `npm test` **146 aprobadas, 0 fallidas**; `npm run build` correcto; `npx cap sync android` correcto; `:app:assembleDebug --offline` terminó `BUILD SUCCESSFUL`. Los reportes conservan ID y se reintentan cada vez como máximo a intervalos de 30 s hasta recibir confirmación, sin crear incidentes nuevos por reintento.

### Reintento de Docker

- En el reintento solicitado el 2026-12-08, el proceso Docker Desktop estaba activo y `docker version` confirmó respuesta del servidor: Docker Desktop 4.98.0, Docker Engine 29.9.2, Linux/amd64. Docker ya no es un bloqueo de disponibilidad.
- Este reintento fue solo de lectura. No se listaron ni alteraron contenedores, y no se crearon recursos Docker. La validación SQL sigue bloqueada por la falta del volcado autorizado del esquema operacional previo; no ejecuté migraciones ni pruebas contra un esquema inventado o contra `sqltests`.

### Búsqueda del esquema previo real

- Inspeccioné las migraciones, SQL, documentación, scripts de backup y artefactos `.sql`/dump del proyecto principal. No hay un dump o DDL completo del esquema operacional base; `DATABASE_SCHEMA.md` y la auditoría confirman que las tablas de negocio se asumen preexistentes.
- `LOCAL_SCHEMA_RECONSTRUCTION_AUDIT.md` menciona `exceptionops-public-schema.sql` temporal, pero el archivo no está en `%TEMP%` ni en el proyecto. Además, ese documento sitúa el dump después de `202612030001`, por lo que ya contiene el efecto de ocho migraciones y no sirve para replay de las 12 desde cero.
- El archivo requerido es `exceptionops-pre-202611230001-public-schema.sql` (o `database_schema.sql` equivalente), schema-only, capturado antes de la primera migración y con definiciones reales de tablas operativas/dependencias. `public.users` debe existir vacía para satisfacer el preflight de `202612010001`. No reconstruí DDL por inferencia, no preparé base, no ejecuté migraciones ni pruebas.

### Filtrado del escáner y revalidación de entrega automática — 2026-12-09

- Subí el corte de predicción COCO-SSD de `0.40` a `0.50`. El reporte automático exige ahora pista estable de al menos 3 cuadros y confianza suavizada `>= 0.55`; el reporte manual aún se puede emitir desde detecciones de 2 cuadros. Esto filtra detecciones débiles, pero no representa una métrica de precisión: faltan imágenes de referencia etiquetadas y ensayo en dispositivo. Se conserva el modelo Lite por velocidad.
- `npm test`: **147 aprobadas, 0 fallidas**; `npm run build`: correcto; `npx cap sync android`: correcto; `:app:assembleDebug --no-daemon --offline`: **BUILD SUCCESSFUL**. `adb devices` no mostró teléfonos conectados.
- La cola automática mantiene la retransmisión con el mismo ID, pero el guardado real contra el backend no se puede certificar: `ck_obstacles_source` está confirmado por el usuario como rechazo actual y la migración correctiva sigue sin aplicación/validación SQL. Sin una base QA con el esquema real previo no ejecuté dicha migración ni declaré persistencia de extremo a extremo.
- Aclaración funcional solicitada: automático significa enviar cada categoría y nivel de riesgo que el detector clasifique, incluidas detecciones Persona; solo se filtran pistas inestables (<3 cuadros) y confianza menor a 0,55. Quité la excepción anterior que ignoraba Persona. Revalidado: `npm test` **147/147**, `npm run build`, `npx cap sync android` y `:app:assembleDebug --no-daemon --offline` correctos. El APK actualizado contiene el flujo inclusivo (SHA-256 `FBF3485C10059D52CD340D9D19733597BEB8A09F9A3CF4CDB2BB67B1A1F85E5D`). El envío al dashboard continúa condicionado por la migración/backend y no está afirmado como funcional en servidor.
