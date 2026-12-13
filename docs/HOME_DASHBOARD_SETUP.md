# Home y dashboard

- El home es la pantalla inicial para personas sin sesión; el menú **Platform → Command Center** abre el login. El CTA principal también abre el login cuando muestra **Open the Command Center** (o su traducción).
- Tras autenticar, se muestra el dashboard nuevo con los servicios de robots, incidentes, eventos, alertas y operaciones que ya usa el proyecto. La sesión persiste y `/login` y `/dashboard` se pueden abrir directamente.
- El formulario de demo guarda el correo normalizado en `public.demo_requests`; la tabla no permite lecturas públicas y limita a una solicitud por correo al día. Para habilitarlo, aplica `supabase/migrations/202611270001_demo_requests.sql` al proyecto Supabase.
- Los contadores y eventos animados del home siguen siendo datos de demostración del propio diseño. El dashboard muestra los datos obtenidos de Supabase.
