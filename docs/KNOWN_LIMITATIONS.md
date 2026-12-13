# Estado actual y pendientes

**Actualizado:** 2026-12-05. Este documento reemplaza el resumen de auditoría inicial de noviembre para describir el estado comunicado y compilado más recientemente.

## Confirmado

- El usuario confirmó que `202612030001_scanner_report_bundle.sql` se aplicó en `exceptionops-dev` y que `npx supabase db push --remote` terminó correctamente. La lista remota anterior tenía sincronizadas todas las versiones hasta `202612020002`.
- La versión remota comunicada tiene `202612030001_scanner_report_bundle.sql`; esa función aún crea una alerta cuando recibe prioridad crítica. Las migraciones locales nuevas cambian ese flujo para requerir revisión humana, pero todavía no están aplicadas ni validadas en Supabase.
- El frontend Angular se compiló y `npx cap sync android` se completó. `assembleDebug` terminó con `BUILD SUCCESSFUL`; esto confirma APK de depuración, no instalación ni pruebas en un dispositivo real.
- La integración del detector y de las asignaciones existe en el frontend. Las pruebas de extremo a extremo con cámara y una sesión independiente todavía requieren dispositivos y cuenta de prueba.
- Las plantillas HTML de confirmación y recuperación están en `supabase/templates/`, y `supabase/config.toml` las referencia. Esos archivos locales no configuran por sí solos el proyecto Auth alojado.
- El cliente utiliza las API experimentales de passkeys de Supabase JS. No se ha verificado su activación remota ni su uso con el dominio final o con el WebView de Android.

## Pendiente para habilitar correos y passkeys

- Elegir y controlar un dominio para el sitio y verificarlo en un proveedor de correo transaccional.
- Configurar SMTP, DNS de envío, remitente, Site URL, URL de redirección y plantillas en el proyecto Supabase alojado. La guía está en `docs/SMTP_Y_PLANTILLAS.md`.
- Configurar el RP ID/orígenes WebAuthn una vez definido el dominio. El RP ID debe mantenerse estable porque cambiarlo invalida passkeys existentes.
- Para Android nativo hacen falta el certificado de firma que se utilizará y una comprobación del origen de aplicación admitido; el comportamiento de passkeys dentro del APK de Capacitor sigue sin probarse.

## Pendiente de validar en dispositivos y sesión de prueba

- Probar webcam integrada y webcam USB en laptop; probar permisos y cámara trasera en Android.
- Con una cuenta técnica de prueba y un robot de prueba, verificar registro del reporte, foto privada, incidente, obstáculo, evento, alerta crítica y navegación entre las secciones.
- Probar asignar un incidente a esa cuenta y confirmar que aparece en su bandeja de notificaciones.
- Medir detección y distancia con objetos conocidos a varias distancias y condiciones de iluminación. El detector actual usa COCO-SSD, agrupa las clases visibles como Persona u Objeto y estima distancia con una sola cámara. No identifica con fiabilidad toda maquinaria/herramienta y no es un sistema certificado para prevenir lesiones.
- Para una clasificación industrial más fiable se requiere un modelo/dataset especializado y evaluación del entorno real; cualquier servicio de IA externo necesitaría decisión de privacidad, proveedor y credenciales del backend.

## Fuera de alcance por decisión vigente

- Arduino y `ingest-sensor-data` siguen en pausa. No se configuró `EXCEPTIONOPS_SENSOR_INGEST_TOKEN` ni se desplegó una integración de hardware.
- El acceso de vinculación laptop-celular queda fuera del flujo actual de Escáner. La app Android abre el escáner en el dispositivo; el código de emparejamiento legado no debe ser requisito para este modo.

## Limitación de privilegios del proyecto

El cambio de privilegios predeterminados de `supabase_admin` falló con `42501 permission denied to change default privileges`. No se intentó cambiar propietarios, roles o permisos para sortear la restricción. La revocación sobre tablas existentes y los privilegios predeterminados de `postgres` se conservan según el estado confirmado por el usuario.

Las operaciones de autenticación administrativa permanecen en Edge Functions/RPC protegidas. Nunca se incorpora una clave `service_role` o `secret` en Angular.

## Actualización detector — 2026-12-05

- El código local conserva COCO-SSD 2.2.3 con `lite_mobilenet_v2`; las correcciones actuales mejoran consistencia/seguimiento y trazabilidad, no la capacidad base de reconocimiento.
- Las pruebas sintéticas locales pasan, pero no se ha medido precisión con dataset etiquetado ni rendimiento de cámara en laptop/teléfono. No usar para decisiones de seguridad certificadas.
- La estimación de distancia sigue siendo monocular y aproximada. Los metadatos nuevos la etiquetan como estimación.
- La migración `202612050001_scanner_detection_metadata.sql` es local y pendiente. Los reportes nuevos requieren esa sobrecarga RPC para guardar metadatos; la RPC histórica se conserva para clientes antiguos.
- La revisión humana de `Critical` está preparada localmente en `202612050001` y `202612050002`: la propuesta del cliente se registra como `High` pendiente; solo admin/supervisor puede confirmarla y disparar alerta crítica. Falta aplicar/verificar estas migraciones en un entorno de prueba. El servidor valida decisión y permisos, pero la evidencia de cámara sigue originándose en el cliente y requiere validación física.
- La versión local del frontend que envía metadatos necesita la sobrecarga RPC de `202612050001`; si no existe, ahora presenta un error explícito y no degrada silenciosamente el envío. La revisión requiere además la RPC de `202612050002`.
- El selector de técnicos de supervisores usa la nueva RPC restringida de `202612050003`; falta aplicarla para habilitar asignaciones desde cuentas supervisoras. Admin conserva su lectura existente de perfiles.
- No se pudo ejecutar SQL localmente: el acceso al Docker Engine está denegado en este entorno y no hay `psql` disponible. La revisión hecha hasta ahora es estática; `202612050001`, `202612050002` y `202612050003` aún necesitan ensayo en una base desechable de QA antes de aplicar en cualquier proyecto alojado.
- No hay dispositivos Android conectados (`adb devices -l` no listó ninguno), por lo que no se pudo instalar ni validar el APK en un teléfono.
- La ejecución directa de `npx ng serve` sin límite de workers terminó con código 1 en este entorno. `npm start` quedó corregido con un launcher que fija `NG_BUILD_MAX_WORKERS=1`; el servidor permaneció activo y las rutas `/login` y `/assets/scanner.html` respondieron HTTP 200. Para iniciar localmente usa `npm start`.
- La carpeta `.git` no contiene commits ni archivos indexados, así que no se puede comparar con un baseline previo ni aislar cambios que existieran antes de este trabajo.
