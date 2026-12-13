# ExceptionOps Robotics

Sistema web y Android para supervisar una flota de robots, administrar incidentes y asignaciones, registrar eventos y reportar excepciones desde un escáner visual. La aplicación usa Angular/Ionic, Capacitor y Supabase.

> **Estado de entrega (9 dic 2026):** compilación web y APK Android debug completados tras ajustes responsive móviles. No se probó en un teléfono físico ni se ejecutó contra Supabase remoto en esta revisión. Las pruebas SQL en QA local sí se ejecutaron: 101/101 aprobadas; ver `docs/SQL_QA_RESULTADO_2026-12-09.md`. El detector y la distancia estimada son experimentales, no están certificados para seguridad industrial.

## Funcionalidades

- Acceso y registro con Supabase Auth, perfiles y roles `admin`, `supervisor` y `technician`.
- Dashboard, flota de robots, incidentes, alertas, eventos, categorías, asignaciones, comentarios, analítica y configuración.
- Escáner con selección de robot, detección visual en navegador/dispositivo y flujo de reporte manual/automático al dashboard.
- Aplicación Android empaquetada con Capacitor; la cámara requiere permiso del dispositivo.
- Funciones Edge para acciones administrativas y emparejamiento móvil; la ingestión de sensores físicos está pausada.

Consulta la [guía de usuario](docs/GUIA_USUARIO.md), [documentación general y pasos de entrega](docs/ENTREGA_PROYECTO.md), [presentación del equipo](docs/PRESENTACION_EQUIPO.md), [diagrama de base de datos](docs/DATABASE_ERD.md), [límites conocidos](docs/KNOWN_LIMITATIONS.md) y [guía de compilación Android](docs/ANDROID_BUILD.md).

## Requisitos

- Node.js 20.19+ o 22.12+ y npm.
- Cuenta/proyecto Supabase configurados para Authentication, PostgreSQL, Storage y Edge Functions que se habiliten.
- Para generar APK: Android Studio/Android SDK, JDK compatible con Gradle y wrapper incluido en `android/`.
- Para respaldo PostgreSQL: `pg_dump`; para restaurar: `psql`.

## Configuración web

1. Abre la terminal en la raíz del proyecto.
2. Copia `.env.example` a `.env`.
3. Configura `SUPABASE_URL` y `SUPABASE_ANON_KEY` con valores públicos del proyecto de desarrollo/QA. No pongas claves `service_role`/secret ni contraseña PostgreSQL en el frontend.
4. El ZIP no incluye `node_modules`. Instala dependencias y arranca:

   ```powershell
   npm ci
   npm start
   ```

5. Abre `http://localhost:4200`.

`npm start` sincroniza las variables públicas a `src/environments/environment.ts`. No compartas `.env` ni archivos generados con valores locales. Para compilar la web ejecuta `npm run build`.

## Base de datos y backend

- Las migraciones están en `supabase/migrations/` y deben revisarse y aplicarse en orden, solo en el proyecto autorizado. Hay 12 migraciones originales y dos correcciones locales posteriores: `202612090001_scanner_insert_contract.sql` y `202612090002_revoke_anon_admin_rpcs.sql`.
- `exceptionops-current-schema.sql` es un snapshot schema-only sin filas. No representa el esquema histórico previo a todas las migraciones ni sustituye el baseline histórico. Incluye dependencias específicas de Supabase.
- El QA local del 9 dic 2026 ejecutó 12 archivos de prueba SQL: **101 aprobadas, 0 fallidas, 0 errores**. El entorno usó el snapshot actual y migraciones locales seleccionadas; el replay histórico completo aún requiere el esquema previo a `202611230001`. Ver [informe SQL QA](docs/SQL_QA_RESULTADO_2026-12-09.md).
- No ejecutes SQL en producción para probarlo. Antes de publicar, confirma qué migraciones faltan en el entorno autorizado.

## Android

Desde la raíz, con Android SDK configurado:

```powershell
npm run build
npx cap sync android
.\android\gradlew.bat -p android assembleDebug --no-daemon --offline
```

El APK debug se genera en `android/app/build/outputs/apk/debug/app-debug.apk`. No está firmado para distribución de Play Store. Para instalación, cámara, sesión y experiencia responsive hace falta validación en teléfonos físicos.

## Pruebas disponibles

- `npm test` ejecuta las pruebas automatizadas backend del repositorio.
- Las pruebas SQL están en `supabase/tests/`; evidencia del QA local está en `docs/sql-qa-results/2026-12-09/`.
- La compilación no comprueba autenticación remota, políticas RLS, persistencia real, cámara ni envío end-to-end.

## Seguridad y entrega

- `.env` está excluido por `.gitignore`. No subas secretos, dumps con datos personales/operativos ni backups a Git.
- Los nombres de integrantes deben añadirse a `docs/PRESENTACION_EQUIPO.md`; no se inventaron porque no están registrados en el proyecto.
- Los scripts de backup/restore solicitan conexión PostgreSQL mediante variables de entorno. Verifica el destino y restaura solo en una base separada.
