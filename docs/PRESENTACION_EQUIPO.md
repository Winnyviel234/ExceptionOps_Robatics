# Presentación del equipo

![Logotipo de ExceptionOps Robotics](../src/assets/exceptionops-email-logo.png)

## ExceptionOps Robotics

**Plataforma web y Android para supervisión de robots y gestión de excepciones.**

### Propósito

Reunir en un mismo tablero el estado de la flota, los eventos y las excepciones para facilitar su revisión, asignación y seguimiento por el equipo de operaciones.

### Funciones principales

- Panel de operaciones con robots, eventos, alertas e incidentes.
- Gestión de flota, categorías, comentarios y asignaciones de incidentes.
- Escáner visual con selección del robot y reporte de excepciones al dashboard.
- Control de acceso por roles y persistencia mediante Supabase.
- Aplicación Android construida con Capacitor.

### Arquitectura resumida

`Angular/Ionic → Supabase Auth + PostgreSQL/PostgREST + Storage/Edge Functions`

`Android → Capacitor/WebView → la misma aplicación web y servicios configurados`

### Equipo

Los nombres de las personas integrantes no constan en el repositorio. Completar antes de presentar:

| Integrante | Rol / responsabilidad |
|---|---|
| [Nombre completo] | [Responsabilidad] |
| [Nombre completo] | [Responsabilidad] |
| [Nombre completo] | [Responsabilidad] |

- **Institución / curso:** [Completar si corresponde]
- **Docente / asesor:** [Completar si corresponde]
- **Fecha de presentación:** [Completar]

### Guion breve de demostración

1. Iniciar sesión con una cuenta de prueba.
2. Mostrar el dashboard y la flota de robots.
3. Abrir el escáner, seleccionar el robot y probar el reporte con cámara disponible.
4. Revisar en el dashboard el incidente y su estado; mostrar la asignación y el seguimiento si están configurados en QA.

La demostración de persistencia requiere un Supabase de QA con las migraciones compatibles aplicadas. La revisión del escáner en cámara física y la calidad del detector deben describirse como trabajo pendiente de validación en campo; no se deben presentar como precisión certificada.
