# Diagrama de base de datos

## Alcance de la fuente

El diagrama resume las tablas y llaves foráneas visibles en `exceptionops-current-schema.sql`, el snapshot SQL proporcionado para el estado Supabase. Es una exportación de `public` sin filas; no reconstruye el esquema histórico anterior a las migraciones y no acredita el estado remoto actual. Las entidades de Auth (`auth.users`) y Storage son dependencias externas de Supabase. Confirma el esquema objetivo antes de desplegar.

## Entidades y relaciones

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : "id"
    PROFILES ||--o{ EO_MOBILE_SCANNER_PAIRINGS : "owner_user_id"
    PROFILES ||--o{ AUDIT_LOGS : "actor_user_id"
    PROFILES ||--o{ INCIDENT_ASSIGNMENTS : "assigned_by_user_id"
    PROFILES ||--o{ INCIDENT_ASSIGNMENTS : "assigned_to_user_id"
    PROFILES ||--o{ INCIDENT_COMMENTS : "author_user_id"
    PROFILES ||--o{ OBSTACLE_STATUS_HISTORY : "changed_by_user_id"
    PROFILES ||--o{ ROBOT_STATUS_HISTORY : "changed_by_user_id"
    PROFILES ||--o{ SYSTEM_SETTINGS : "updated_by_user_id"
    PROFILES ||--o{ USER_SESSIONS : "user_id"

    ROBOTS ||--o{ INCIDENTS : "robot_id"
    ROBOTS ||--o{ ALERTS : "robot_id"
    ROBOTS ||--o{ OBSTACLES : "robot_id"
    ROBOTS ||--o{ ROBOT_EVENTS : "robot_id"
    ROBOTS ||--o{ ROBOT_STATUS_HISTORY : "robot_id"

    INCIDENTS ||--o{ ALERTS : "incident_id"
    INCIDENTS ||--o{ INCIDENT_ASSIGNMENTS : "incident_id"
    INCIDENTS ||--o{ INCIDENT_COMMENTS : "incident_id"
    INCIDENTS ||--o{ OBSTACLES : "incident_id"
    INCIDENTS ||--o{ ROBOT_EVENTS : "incident_id"
    OBSTACLE_CATEGORIES o|--o{ OBSTACLES : "category_id"
    OBSTACLES ||--o{ OBSTACLE_STATUS_HISTORY : "obstacle_id"

    EO_SENSOR_MEASUREMENTS ||--o| EO_OBSTACLE_DETECTIONS : "measurement_id"

    AUTH_USERS {
        uuid id PK
    }
    PROFILES {
        uuid id PK,FK
        text role
        boolean is_active
        text email
        timestamptz admin_approved_at
    }
    ROBOTS {
        varchar id PK
        varchar model
        varchar status
        integer health
        boolean is_active
    }
    INCIDENTS {
        uuid id PK
        varchar robot_id FK
        varchar priority
        varchar status
        text evidence_path
    }
    OBSTACLES {
        uuid id PK
        varchar robot_id FK
        uuid incident_id FK
        uuid category_id FK
        varchar source
        varchar status
    }
    ALERTS {
        uuid id PK
        varchar robot_id FK
        uuid incident_id FK
        varchar severity
        varchar status
    }
    ROBOT_EVENTS {
        uuid event_id PK
        varchar robot_id FK
        uuid incident_id FK
        uuid scanner_report_id
        json metadata
    }
    INCIDENT_ASSIGNMENTS {
        uuid id PK
        uuid incident_id FK
        uuid assigned_to_user_id FK
        uuid assigned_by_user_id FK
    }
    INCIDENT_COMMENTS {
        uuid id PK
        uuid incident_id FK
        uuid author_user_id FK
        varchar comment
    }
    OBSTACLE_CATEGORIES {
        uuid id PK
        varchar name
        boolean is_active
    }
    OBSTACLE_STATUS_HISTORY {
        uuid id PK
        uuid obstacle_id FK
        uuid changed_by_user_id FK
    }
    ROBOT_STATUS_HISTORY {
        uuid id PK
        varchar robot_id FK
        uuid changed_by_user_id FK
    }
    AUDIT_LOGS {
        integer id PK
        uuid actor_user_id FK
        varchar action
        timestamptz occurred_at
    }
    SYSTEM_SETTINGS {
        varchar key PK
        uuid updated_by_user_id FK
    }
    USER_SESSIONS {
        uuid id PK
        uuid user_id FK
        varchar token_hash
        timestamptz expires_at
    }
    EO_SENSOR_MEASUREMENTS {
        uuid id PK
        text event_key UK
        text robot_id
        text sensor_id
        numeric distance_cm
        timestamptz measured_at
    }
    EO_OBSTACLE_DETECTIONS {
        uuid id PK
        uuid measurement_id FK,UK
        text robot_id
        numeric threshold_cm
        text status
    }
    EO_MOBILE_SCANNER_PAIRINGS {
        uuid id PK
        uuid owner_user_id FK
        text robot_id
        text status
        timestamptz expires_at
    }
    EO_MOBILE_SCANNER_ATTEMPTS {
        text source_hash PK
        smallint attempt_count
        timestamptz blocked_until
    }
    DEMO_REQUESTS {
        uuid id PK
        text email
        timestamptz created_at
    }
    USERS {
        uuid id PK
        varchar username
        varchar role
    }
    ALEMBIC_VERSION {
        varchar version_num PK
    }
```

## Tablas sin FK declarada en este snapshot

`demo_requests`, `users` (legacy), `alembic_version` y `eo_mobile_scanner_attempts` no muestran relaciones FK en este archivo. La relación de las detecciones de sensor con la flota se conserva como identificador textual, no como FK a `robots`.

## Puntos de interpretación

- `profiles.id` referencia `auth.users.id`; una base PostgreSQL sin el esquema `auth` de Supabase no puede restaurar esta definición directamente.
- La exportación habilita RLS y define políticas, funciones, grants y objetos dependientes de extensiones/Storage Supabase. Su carga no equivale a instalar una instancia compatible.
- Se observan restricciones duplicadas para integridad general y flujo del escáner en las relaciones con incidentes; algunas se declaran `NOT VALID` en el snapshot. Esto debe conservarse/revisarse con el administrador del esquema antes de cambios.
- `scanner_report_id` no tiene FK en el snapshot mostrado.
- El ERD está hecho para comunicar entidades y FKs; el SQL de referencia contiene los nombres y tipos completos.
