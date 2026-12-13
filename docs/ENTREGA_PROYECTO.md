# Guía general de entrega — ExceptionOps Robotics

## 1. Identificación

- **Nombre:** ExceptionOps Robotics
- **Tipo:** aplicación web responsive y aplicación Android basada en Capacitor.
- **Propósito:** apoyar la supervisión de robots, registrar eventos y atender excepciones mediante incidentes, alertas y asignaciones.
- **Tecnologías:** Angular 20, TypeScript, Ionic, Capacitor 9, Supabase Auth/PostgreSQL/Storage/Edge Functions.
- **Identificador Android:** `com.exceptionops.robotics`.
- **Logo:** `src/assets/exceptionops-email-logo.png`.

La información del equipo está en [Presentación del equipo](PRESENTACION_EQUIPO.md). Los nombres no aparecen en los archivos revisados y quedan pendientes de completar.

## 2. Contenido del proyecto

| Ruta | Contenido |
|---|---|
| `src/app/` | Login, dashboard, navegación, operaciones, persistencia cliente y escáner. |
| `src/assets/scanner.html` | Interfaz y flujo del escáner; recursos web relacionados en `src/assets/`. |
| `supabase/migrations/` | 12 migraciones originales y dos correcciones locales: `202612090001_scanner_insert_contract.sql` y `202612090002_revoke_anon_admin_rpcs.sql`. |
| `supabase/tests/` | Pruebas SQL de contratos y reglas de acceso para ejecución aislada. |
| `supabase/functions/` | Edge Functions de administración, emparejamiento e ingestión de sensores. |
| `supabase/templates/` | Plantillas HTML de correo de autenticación. |
| `android/` | Proyecto nativo de Capacitor y recursos de la app Android. |
| `hardware/` | Protocolo/puente de sensores; ingestión de hardware está pausada. |
| `docs/` | Guía de usuario, entrega, backend, QA, riesgos y operación. |
| `exceptionops-current-schema.sql` | Exportación del esquema Supabase compartida para referencia, sin filas. |
| `package.json`, `package-lock.json` | Dependencias y comandos reproducibles del frontend. |

## 3. Instalación y ejecución web

1. Instala Node.js y npm compatibles con Angular/Capacitor.
2. En la raíz del proyecto, crea `.env` copiando `.env.example`.
3. Configura `SUPABASE_URL` y `SUPABASE_ANON_KEY` con valores públicos del proyecto Supabase de desarrollo/QA. No uses claves secret/service role en el cliente.
4. El ZIP no incluye `node_modules`. Ejecuta `npm ci` primero; esto instala Ionic y las demás dependencias del lockfile.
5. Arranca la aplicación:

   ```powershell
   npm ci
   npm start
   ```

6. Abre `http://localhost:4200`.

Para aprender los flujos de acceso, dashboard, escáner, reportes y seguimiento, consulta la [Guía de usuario](GUIA_USUARIO.md).

Para compilación de producción web: `npm run build`. La configuración `.env` debe corresponder al entorno elegido.

## 4. Base de datos y despliegue

1. Selecciona un proyecto Supabase de QA, no producción, y confirma que el esquema base es compatible con las migraciones.
2. Revisa [el diagrama](DATABASE_ERD.md), [auditoría de reconstrucción local](LOCAL_SCHEMA_RECONSTRUCTION_AUDIT.md) y [plan SQL](SQL_VALIDATION_PLAN.md).
3. Compara las versiones ya aplicadas con los archivos bajo `supabase/migrations/`.
4. Aplica solo las migraciones faltantes, en orden, mediante el flujo autorizado del equipo.
5. Ejecuta los SQL de `supabase/tests/` únicamente en una base QA desechable y registra la salida real.
6. Configura Auth, Storage y Edge Functions por separado según sus guías.

`exceptionops-current-schema.sql` es un snapshot de esquema sin datos, no el esquema histórico pre-migraciones y no un backup completo. En QA local se ejecutaron 101/101 aserciones sobre este snapshot y las migraciones locales seleccionadas; el informe [SQL QA](SQL_QA_RESULTADO_2026-12-09.md) contiene evidencia. Esto no verifica el backend remoto ni reconstruye toda la historia, para lo cual falta el esquema previo a `202611230001`.

## 5. Ejecución de pruebas

```powershell
npm test
```

Las pruebas SQL se ejecutan por separado en el entorno aislado correcto; no deben dirigirse a producción ni a los proyectos locales protegidos. Las pruebas web sintéticas no verifican precisión real de cámara, dispositivo, Supabase o envío end-to-end.

## 6. Generar APK Android

Con Android Studio/SDK y JDK instalados, desde la raíz:

```powershell
npm run build
npx cap sync android
.\android\gradlew.bat -p android assembleDebug --no-daemon --offline
```

Salida: `android/app/build/outputs/apk/debug/app-debug.apk`. Para usarlo, instala el APK en un Android y concede permiso de cámara cuando se solicite. El artefacto debug no es una versión firmada de producción.

## 7. Backup y restauración

- El snapshot existente `exceptionops-current-schema.sql` solo contiene definiciones del esquema, no registros.
- Para un respaldo actual de una base PostgreSQL se requieren `pg_dump`, conexión al destino correcto y un directorio privado. Usa [scripts/backup/backup-postgres.ps1](../scripts/backup/backup-postgres.ps1) siguiendo [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
- No se creó backup de datos durante esta entrega ni se ejecutó restauración.
- Restaurar modifica el destino. Requiere revisar el archivo, usar una base separada y confirmar `RESTORE` explícitamente en el script.

## 8. Estado verificable y límites

- La compilación web y Android debug se completaron el 9 de diciembre de 2026 después de ajustes móviles. La compilación solo acredita que se generaron los artefactos.
- El QA SQL aislado aprobó 101/101 aserciones; consulta `SQL_QA_RESULTADO_2026-12-09.md`. No se ejecutó `npm test` en esta entrega.
- No se conectó Supabase remoto. Las migraciones QA se aplicaron solo al stack desechable local; no se aplicaron a un proyecto alojado.
- No se probó el APK en un teléfono físico. Cámara, permisos, responsive real y persistencia deben verificarse en dispositivo.
- El detector visual y la distancia monocular son experimentales; no son un sistema certificado de seguridad ni tienen una métrica de precisión de campo.
- El esquema SQL exportado es una fotografía de un momento anterior al conjunto de cambios locales más recientes; puede no contener los últimos metadatos/RPC.

## 9. Información pendiente del equipo

Completar nombres de integrantes, roles académicos/profesionales, institución y curso si corresponden. Nombrar una persona responsable de QA y una responsable de despliegue antes de la entrega externa.
