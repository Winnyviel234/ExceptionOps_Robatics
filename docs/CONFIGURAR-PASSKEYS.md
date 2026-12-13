# Habilitar acceso con passkeys

El frontend ya llama a `registerPasskey()` y `signInWithPasskey()` de Supabase JS con `experimental.passkey: true`. Esta API continúa marcada como experimental. No se almacenan huellas, rostros ni claves privadas en ExceptionOps; el autenticador del sistema operativo o del gestor de credenciales realiza la verificación local.

## Dato necesario antes de producción

Define el dominio HTTPS definitivo del sitio antes de inscribir usuarios. Por ejemplo, si el sitio será `https://app.tudominio.com`:

- **RP display name:** `ExceptionOps Robotics`
- **RP ID:** el dominio base correspondiente, sin protocolo, puerto ni ruta (por ejemplo `tudominio.com`).
- **Allowed origins:** los orígenes exactos que se usarán, por ejemplo `https://app.tudominio.com` y, si aplica, `https://tudominio.com`.

El host de cada origen debe ser el RP ID o un subdominio suyo. WebAuthn requiere HTTPS; localhost solo sirve para desarrollo. El RP ID queda ligado criptográficamente a las passkeys: cambiarlo después obliga a los usuarios a registrar credenciales nuevas.

## Configuración en Supabase

1. En el proyecto `exceptionops-dev`, abre **Authentication → Passkeys**.
2. Activa passkeys y configura el nombre, RP ID y origins anteriores, usando exclusivamente el dominio que hayas elegido.
3. Inicia sesión con contraseña desde un origen permitido, entra a **Configurations → Sesión actual** y selecciona **Activar acceso biométrico en este dispositivo**.
4. Cierra sesión y prueba **Acceso Biométrico** en el mismo navegador/dispositivo.
5. Repite en otro dispositivo y confirma que la cuenta solo accede si su perfil está activo.

## APK Android

El identificador Android ya es `com.exceptionops.robotics`. La configuración web no basta para certificar passkeys en un APK: Supabase también admite origins nativos con formato `android:apk-key-hash:<SHA-256 base64url del certificado de firma>`. Para usarlo:

1. Decide qué keystore firmará la versión que probarás/publicarás; debug y release tienen certificados distintos.
2. Calcula el hash del certificado que corresponda y añade el origin Android permitido en Authentication → Passkeys.
3. Verifica la asociación del paquete/certificado que exige Android Credential Manager y prueba registro e inicio en el dispositivo.
4. Si el WebView de Capacitor no ofrece el autenticador del sistema, habrá que implementar un puente nativo de Credential Manager que use las ceremonias `startRegistration`/`verifyRegistration` y `startAuthentication`/`verifyAuthentication` de Supabase.

No se generó ni instaló un keystore de release, no se eligió un dominio y no se habilitó una configuración remota de passkeys. No configures `localhost` como dominio de producción. Consulta la [guía oficial de Supabase Passkeys](https://supabase.com/docs/guides/auth/passkeys), que indica el RP ID/origin, el origin Android y que cambiar el RP ID invalida passkeys existentes.
