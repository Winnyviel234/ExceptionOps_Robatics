# Auditoría técnica inicial — ExceptionOps Robotics

> **Nota de vigencia (2026-12-05):** este documento conserva el diagnóstico histórico de noviembre. Para el estado actual del código, la migración local de metadatos del detector y la verificación del APK, consulta `IMPLEMENTATION_PROGRESS.md`, `KNOWN_LIMITATIONS.md` y `QA_END_TO_END.md`. La raíz sí contiene `.git`, pero no hay commits ni archivos indexados: Git no puede reconstruir un baseline ni atribuir cambios previos.

**Fecha:** 2026-11-23  
**Alcance:** backend. No se modifican diseño, plantillas, estilos, imágenes ni código de interfaz.  
**Proyecto:** `C:\Users\Administrator\Downloads\exceptionops-robotics-download\ExceptionOps-Robotics`

## Resumen ejecutivo

El proyecto es una aplicación Angular independiente que usa Supabase JS desde el navegador; no hay un servidor de aplicación propio. El backend local consiste en un script SQL de perfiles, roles y políticas que presupone que varias tablas operativas ya existen en Supabase. No hay migraciones versionadas, definición completa del esquema, Edge Functions, cliente de hardware, pruebas backend ni respaldos.

El frontend incluye flujos de autenticación y operaciones CRUD para robots, incidentes, obstáculos, alertas, comentarios, asignaciones y configuración. Esta auditoría no modifica esos flujos. La integración con la base real no puede certificarse: no se encontró un esquema completo en archivos y la consulta GET al catálogo PostgREST remoto respondió HTTP 401. No se leyeron registros ni se ejecutó SQL.

## Estructura observada

- `src/app/app.component.ts`, `.html` y `.css`: componente raíz que concentra navegación, datos, formularios, CRUD, analítica y diagnósticos.
- `src/app/data.service.ts`: cliente Supabase y operaciones PostgREST genéricas.
- `src/environments/environment.ts`: configuración generada con URL y clave pública de Supabase.
- `scripts/sync-env.mjs`: sincroniza URL y clave pública desde `.env`; no consume la clave de servidor.
- `supabase/01_profiles_and_access.sql`: perfiles, roles, trigger de alta y políticas/grants para tablas operativas existentes.
- `src/assets/references/`: ocho imágenes de referencia visual que se preservan.
- `README.md`, `preview.html`, configuración Angular/TypeScript y lockfile npm.
- No existen `docs/`, esquema completo, CSV de esquema, `supabase/config.toml`, migraciones, Edge Functions, código Arduino/Python, scripts de backup ni pruebas.

## Tecnologías y versiones instaladas

| Componente | Versión / estado |
|---|---|
| Angular | 20.3.35 |
| Angular CLI | 20.3.43 |
| TypeScript | 5.9.3 |
| Supabase JS | 2.119.1 |
| RxJS | 7.8.2 |
| Node.js local | 24.19.0 |
| npm local | 11.17.0 |
| Ionic | No instalado |
| Three.js | No instalado |

`package.json` declara Angular `^20.3.0`, Supabase JS `^2.57.0`, TypeScript `~5.9.2` y RxJS `~7.8.2`. No se requiere añadirlos para el trabajo backend previsto.

## Ejecución

Se ejecutó el compilador Angular en configuración development, sin ejecutar `env:sync` ni alterar el archivo generado de entorno. Resultado: **compilación correcta**, bundle inicial reportado de 2.70 MB. Esto solo valida compilación frontend; no prueba Supabase, SQL, RLS, Realtime, Edge Functions ni hardware.

## Configuración y secretos

- `.env` está incluido en `.gitignore`.
- `.env` contiene nombres de variables de Supabase y otros tokens; no se copiaron sus valores a esta auditoría.
- `sync-env.mjs` solo lee `SUPABASE_URL` y `SUPABASE_ANON_KEY`; no copia `SUPABASE_SECRET_KEY` al bundle.
- La clave pública no permitió el acceso al catálogo (HTTP 401). Se intentó una sola petición GET de metadatos con `SUPABASE_SECRET_KEY`, que también respondió HTTP 401. No se leyeron registros, no se ejecutó SQL ni se realizaron escrituras; la clave no se imprimió.
- El archivo de entorno de Angular contiene configuración pública Supabase; su clave no se reproduce aquí.

## Git

No se encontró `.git` en la raíz. Git no pudo determinar rama, historial, cambios pendientes ni archivos sin seguimiento; por tanto, no es posible establecer el estado previo de cambios del usuario. Se conservarán los archivos existentes y el trabajo se limitará a backend y documentación.

## Persistencia y seguridad existentes

El script SQL presupone las tablas `robots`, `incidents`, `alerts`, `obstacles`, `obstacle_categories`, `robot_events`, `incident_assignments`, `incident_comments`, `obstacle_status_history`, `robot_status_history`, `audit_logs`, `system_settings` y `user_sessions`. También crea `profiles` si no existe.

Incluye roles `admin`, `supervisor` y `technician`; un trigger crea perfiles con rol técnico; funciones para leer/comprobar rol; `admin_update_profile_access`; activación de RLS, grants y políticas. El script elimina y recrea algunos triggers y políticas por nombre para permitir reejecución; no elimina registros. Su ejecución requiere comparar primero el esquema y las políticas antiguas, ya que las políticas permisivas se combinan con OR.

### Riesgos y brechas

1. No hay definición local de columnas, tipos, relaciones, índices ni constraints operativos.
2. `ALTER TABLE`, grants y políticas fallarán si una tabla/secuencia esperada no existe o difiere del esquema supuesto.
3. La RLS actual reserva escritura de obstáculos a admin/supervisor, mientras que el alcance permite a técnicos reportarlos; deben armonizarse permisos y modelo de ingestión.
4. La ingestión de sensores no puede usar una clave privilegiada en el navegador. No existe endpoint confiable ni control de duplicados.
5. No hay Realtime, RPC operativas, migraciones versionadas, pruebas RLS, Edge Functions ni políticas Storage.
6. El README menciona un CSV de esquema compartido que no está en la carpeta.
7. No se consultó la base remota ni se hizo un backup/restauración; no se afirma que el respaldo exista o esté probado.

## Estado del backend

| Área | Estado observado |
|---|---|
| Supabase Auth | Integración cliente presente; flujos existen en frontend, sin verificación remota. |
| Perfiles y roles | SQL inicial presente; aplicación y esquema remoto no verificados. |
| RLS | Un script cubre tablas preexistentes; no verificado en base real. |
| PostgreSQL | Sin esquema completo ni migraciones versionadas. |
| RPC | Helpers de rol y operación administrativa; sin RPC de detecciones, incidentes, timeline o métricas. |
| Realtime | No implementado. |
| Edge Functions/API | No implementadas. |
| Sensores | Sin almacenamiento/endpoints dedicados. |
| Hardware | Sin código Arduino, puente Python o protocolo. |
| Backups | Sin scripts locales ni restauración comprobable. |
| QA backend | Sin pruebas automatizadas SQL, RLS, RPC o Edge Functions. |

## Referencias visuales y límites

Las referencias muestran una consola oscura con paneles azul/cian, indicadores, tablas y gráficos. Se consideran contexto solamente: no se cambiarán pantallas, estilos ni navegación. Algunas imágenes representan control autónomo y una “Human-Robot Safety Layer”; el prompt excluye esas funciones y no se implementarán.

## Criterio de implementación

Antes de añadir o alterar tablas operativas es necesario comparar el esquema real para evitar duplicados e incompatibilidades. Hasta disponer de ese esquema, los cambios deben ser aditivos, aislados y explícitos sobre sus dependencias; las instrucciones de aplicación deben identificar lo que queda pendiente de validación remota.

