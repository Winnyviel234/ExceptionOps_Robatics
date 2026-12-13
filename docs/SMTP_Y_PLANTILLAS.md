# SMTP y correos de autenticación

## Estado

El proyecto local ya incluye plantillas HTML de confirmación y recuperación con el nombre ExceptionOps Robotics y el logo preparado:

- `supabase/templates/confirm-signup.html`
- `supabase/templates/recovery.html`
- Configuración local de plantillas en `supabase/config.toml`

El proyecto Supabase alojado todavía necesita que se configure SMTP, el remitente, `Site URL` y las plantillas. No guardes la contraseña SMTP ni una API key en Angular, `.env`, Git o en este documento.

## Proveedor sugerido: Resend

Resend ofrece SMTP compatible con Supabase. Su página de planes actualmente publica una opción gratuita de 3,000 correos transaccionales al mes, con límite diario; revisa las condiciones actuales antes de elegir. La cuenta requiere verificar un dominio de envío para entregar a destinatarios externos.

Para SMTP de Resend, los valores publicados son:

| Campo de Supabase | Valor |
|---|---|
| Host | `smtp.resend.com` |
| Puerto | `465` |
| Usuario | `resend` |
| Contraseña | API key creada en Resend, introducida directamente en Supabase |
| Remitente | Nombre `ExceptionOps Robotics` y una dirección `no-reply@<dominio-verificado>` |

Fuentes: [SMTP personalizado en Supabase](https://supabase.com/docs/guides/auth/auth-smtp), [SMTP de Resend](https://resend.com/changelog/smtp-service), [planes de Resend](https://resend.com/pricing).

## Lo que debes hacer una sola vez

1. Elegir/comprar un dominio que controles. Conviene reservar un host para la app, como `app.<tu-dominio>`, y un remitente dedicado de autenticación, como `no-reply@auth.<tu-dominio>`.
2. Crear una cuenta en Resend y añadir un dominio de envío. Resend mostrará los registros DNS exactos para verificación y autenticación del correo (DKIM/SPF y, cuando corresponda, DMARC). Copia esos valores en el panel del registrador DNS; no inventes los registros.
3. Esperar la verificación del dominio y crear una API key con los permisos mínimos para SMTP.
4. En Supabase, abrir **Authentication → SMTP Settings** e introducir los valores de la tabla. Escribe la API key directamente allí; no me la envíes ni la guardes en el repositorio. Usa `ExceptionOps Robotics` como nombre del remitente y mantén habilitada la confirmación por email.
5. En **Authentication → URL Configuration**, establecer la `Site URL` real y permitir solo las rutas HTTPS de retorno necesarias para login, confirmación y recuperación.
6. En **Authentication → Email Templates**, copiar `confirm-signup.html` en **Confirm signup** y `recovery.html` en **Reset password**. Usar los asuntos configurados en `supabase/config.toml` o los indicados en el panel. La imagen utiliza `{{ .SiteURL }}/assets/exceptionops-email-logo.png`; verifica que esa URL HTTPS cargue públicamente sin login.
7. Usar una cuenta de prueba independiente para mandar una confirmación y una recuperación a tu propio buzón. Comprueba el remitente, logo, enlaces, bandeja de entrada/spam y el estado de confirmación. Supabase aplica límites iniciales de envío al activar un SMTP nuevo; revisa la configuración de rate limits antes de abrir el registro al público.

## Qué no está automatizado

No puedo verificar el dominio DNS, crear la cuenta del proveedor ni introducir una clave SMTP en el panel remoto desde esta sesión. La configuración remota contiene secretos y afecta envíos a usuarios reales; introdúcela tú en los paneles indicados. Cuando termines, dime solo el dominio y que la verificación SMTP quedó activa; no compartas la API key. Yo puedo ayudar a validar las plantillas y el flujo con una cuenta de prueba.
