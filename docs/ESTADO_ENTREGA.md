# Estado de entrega

**Fecha de revisión:** 2026-12-09  
**Ámbito:** proyecto principal local y stack PostgreSQL QA desechable. No se conectó a Supabase remoto.

## Artefactos y evidencia

| Elemento | Estado en esta revisión |
|---|---|
| Código fuente web | Proyecto Angular/Ionic en la raíz, con lockfile npm. |
| Android | Proyecto Capacitor en `android/`; se generó APK debug tras sincronizar el bundle web. No es un APK release. |
| Compilación web | `npm run build -- --progress=false`: completó correctamente el 9 dic 2026. |
| Compilación Android | `:app:assembleDebug --no-daemon --offline`: `BUILD SUCCESSFUL` el 9 dic 2026. |
| Instalación limpia npm | No confirmada en esta revisión: un intento anterior de `npm ci` fue bloqueado por Windows al reemplazar un binario en uso. Los builds se hicieron con dependencias locales ya instaladas. |
| SQL de referencia | `exceptionops-current-schema.sql`: snapshot schema-only sin filas `INSERT`/`COPY`; no es backup de datos ni baseline histórico. |
| Pruebas SQL QA | 12 archivos TAP: 101 aprobadas, 0 fallidas, 0 errores. Evidencia en `SQL_QA_RESULTADO_2026-12-09.md` y `sql-qa-results/2026-12-09/`. |
| Supabase remoto | No conectado; no se leyeron ni escribieron datos. |
| Teléfono físico | No conectado; instalación, cámara, layout real y flujo móvil requieren validación física. |

## Documentación del proyecto

- `README.md`: setup, configuración, comandos de ejecución y límites.
- `docs/ENTREGA_PROYECTO.md`: guía de instalación, pruebas, despliegue, Android y respaldo.
- `docs/PRESENTACION_EQUIPO.md`: identidad, logo, funciones, arquitectura y espacios para nombres del equipo.
- `docs/DATABASE_ERD.md`: ERD basado en las FKs del SQL de referencia.
- `docs/BACKUP_RESTORE.md`: distingue el snapshot de esquema del backup completo y explica los scripts.
- `docs/SQL_QA_RESULTADO_2026-12-09.md`: informe con evidencia del QA SQL.

## Pendientes antes de aceptación integral

1. Obtener un dump schema-only real previo a `202611230001` y repetir QA para validar la cadena histórica completa. El QA ejecutado valida el snapshot actual más las migraciones seleccionadas, no sustituye ese baseline.
2. Ejecutar las pruebas automatizadas del proyecto principal y conservar su salida.
3. Validar login, persistencia de un reporte, alertas, asignaciones y RLS con cuenta y robot de QA autorizados.
4. Instalar el APK en teléfonos de referencia y comprobar responsive, permiso/cámara, escáner y envío.
5. Medir la calidad del detector con un conjunto etiquetado; todavía no hay cifra de precisión verificada.
6. Completar nombres reales de integrantes, roles, institución/curso, docente y fecha de presentación.

## Acciones externas necesarias

- Para el replay histórico: el archivo `exceptionops-pre-202611230001-public-schema.sql` o backup schema-only equivalente, obtenido de una fuente autorizada sin compartir credenciales.
- Para validación real de dispositivo: teléfono Android físico con cámara y cuenta/robot de prueba.
- Para pruebas integrales de backend: credenciales de QA gestionadas por el responsable; no se necesitan para este QA local.
- Para completar la presentación: nombres y roles reales del equipo.
