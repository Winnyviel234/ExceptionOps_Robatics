# ExceptionOps Robotics para Android

## Configuración

- Ionic Angular: `@ionic/angular` 9.0.13.
- Angular: 20.3.35 instalado.
- Supabase JS: 2.119.2; conserva la configuración y el almacenamiento persistente de sesión del cliente actual.
- Capacitor: `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` y `@capacitor/app` 9.0.0.
- App ID: `com.exceptionops.robotics`.
- Nombre: `ExceptionOps Robotics`.
- Web bundle: `dist/exceptionops-robotics/browser`.

Ionic 9 admite Angular 18–22 y recomienda Capacitor 7 o posterior, por lo que las versiones actuales son compatibles. Capacitor 9 necesita Node.js 24+ y Android Studio 2026.1.4+; esta carpeta Android fue generada, pero hace falta instalar Android Studio y el Android SDK para compilar un APK.

## Compilar y sincronizar

Desde la raíz del proyecto, con Node y npm instalados:

```powershell
npx ng build --configuration production
npx cap sync android
npx cap open android
```

En Android Studio, espera a que Gradle termine la sincronización. Luego selecciona **Build > Build Bundle(s) / APK(s) > Build APK(s)** para crear el APK de depuración.

También puede generarse por terminal, una vez instalado Android Studio/SDK:

```powershell
android\gradlew.bat -p android assembleDebug
```

El resultado queda en:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Cada vez que cambie el código Angular, vuelve a compilarlo y ejecuta `npx cap sync android` antes de compilar el APK.
La carpeta de assets copiados que creó `cap add` puede contener un bundle anterior; el APK de prueba debe generarse solo después de ejecutar los dos primeros comandos de nuevo.

## Funciones del dispositivo y Supabase

- El manifiesto declara permiso de cámara y la marca como hardware opcional. Capacitor solicita el permiso Android en tiempo de ejecución cuando el escáner usa la cámara.
- El escáner existente se abre dentro de una vista a pantalla completa en Android; en navegador conserva su ventana emergente. La pantalla comparte mensajes con el escáner por `postMessage` de mismo origen.
- El cliente Supabase sigue usando la clave pública ya configurada, persistencia de sesión del WebView y refresco automático. No se añadió ninguna clave privada ni se alteró la conexión.
- La recuperación de contraseña móvil usa `com.exceptionops.robotics://login`. Antes de probar enlaces reales, agrega exactamente ese URI a **Supabase Dashboard > Authentication > URL Configuration > Redirect URLs**. No hace falta cambiar credenciales. Para el reset desde web se conserva el redirect al origen web actual.
- Prueba instalación, cámara/permiso, login/logout, restauración de sesión al cerrar y abrir, escáner y recuperación de contraseña en un dispositivo Android. Las passkeys y enlaces de confirmación externos aún requieren una prueba nativa específica; la sesión de este equipo no tiene un dominio de producción establecido.

## Recursos

El icono adaptativo y la pantalla de inicio usan recursos vectoriales Android con la marca E en azul/cian, fondo oscuro y acento violeta. El recurso base editable está en `android/app/src/main/res/drawable/ic_exceptionops_foreground.xml`.
