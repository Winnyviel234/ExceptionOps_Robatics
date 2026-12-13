# Registro y aprobación de usuarios

El formulario usa `supabase.auth.signUp()` para crear la cuenta en Supabase Auth. El trigger `on_auth_user_created` crea su fila en `public.profiles`, con nombre, correo, rol `technician` y `is_active = false`. La cuenta pendiente aparece en **Configurations → Usuarios y permisos** para que un administrador la active y asigne el rol. Hasta entonces, contraseña y passkey no permiten entrar al dashboard.

## Activar el flujo en el proyecto Supabase

1. Abre **Supabase → SQL Editor** en el proyecto conectado a la aplicación.
2. Ejecuta el script [202611290001_user_registration_access.sql](../supabase/migrations/202611290001_user_registration_access.sql).
3. Ejecuta también [202611290002_admin_user_actions.sql](../supabase/migrations/202611290002_admin_user_actions.sql). Este paso instala las RPC de Confirmar y Editar. Confirmar verifica el email en Auth y activa el acceso, sin depender de una Edge Function.
4. Para que **Eliminar** funcione, despliega la función protegida de gestión de usuarios con Supabase CLI, vinculada al mismo proyecto:

```sh
supabase functions deploy manage-user
```

5. Si todavía no hay un administrador inicial, registra y confirma su cuenta y, desde SQL Editor, promuévela con:

```sql
update public.profiles
set role = 'admin', is_active = true, updated_at = now()
where lower(email) = lower('CORREO_DEL_ADMIN');
```

La migración también crea perfiles pendientes para usuarios Auth existentes que no tenían fila en `profiles`. No desactiva ni cambia el rol de perfiles que ya existen. Al confirmar, `manage-user` marca el correo como verificado en Supabase Auth y habilita el perfil. El secreto `SUPABASE_SERVICE_ROLE_KEY` se usa solo dentro de Edge Functions; nunca lo pongas en Angular ni en `.env` usado por el frontend.

## Email real al registrarse

Supabase Auth manda su plantilla **Confirm signup** cuando está habilitada la confirmación de email. En **Authentication → Email Templates → Confirm signup**, usa el asunto `Registro recibido — acceso pendiente de aprobación` y copia el contenido de [confirm-signup.html](../supabase/templates/confirm-signup.html). Configura un SMTP propio en **Authentication → SMTP Settings** para que Supabase pueda entregar mensajes a usuarios externos; el proveedor SMTP predeterminado tiene restricciones y no sirve para una entrega general confiable. El registro queda en estado pendiente de administrador hasta que se confirme desde el dashboard.

La plantilla personalizada y el servidor SMTP son ajustes del proyecto Supabase, fuera del repositorio. Las migraciones SQL deben aplicarse al proyecto remoto una vez. Solo la acción **Eliminar** requiere que se despliegue la Edge Function; la clave pública del navegador no tiene permisos para borrar cuentas de Auth.
