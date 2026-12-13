# Guía de usuario — ExceptionOps Robotics

## 1. ¿Para qué sirve?

ExceptionOps Robotics permite consultar una flota de robots, registrar y seguir incidentes, revisar eventos y enviar excepciones detectadas por el escáner al dashboard.

La pantalla inicial es una presentación del producto. Para usar el centro de control, elige **Open the Command Center** y entra con una cuenta habilitada. Las cifras decorativas de la portada/demo no sustituyen los registros reales del dashboard.

## 2. Acceder a la aplicación

### Iniciar sesión

1. Abre la dirección web o la app Android.
2. En **Iniciar sesión**, escribe el correo y la contraseña.
3. Pulsa **Iniciar Sesión**. Puedes seleccionar **Recordarme** si el dispositivo es de confianza.
4. Para recuperar acceso, escribe tu correo y pulsa **¿Olvidaste tu contraseña?**. Sigue el enlace que te envíe el servicio.

### Crear una cuenta

1. En la pantalla de acceso, abre **Registrarse**.
2. Escribe nombre, correo, contraseña y confirmación; acepta los términos.
3. Pulsa **Crear cuenta**.
4. Si el sistema informa que la cuenta está pendiente, espera la confirmación del correo y la aprobación de un administrador. Una cuenta pendiente o inactiva no puede abrir el dashboard.

El rol asignado por defecto es `technician`. Solo un administrador puede habilitar cuentas y asignar permisos administrativos. La entrega de correos depende de la configuración de Auth/SMTP del entorno.

### Salir

Abre el avatar de la esquina superior derecha y elige **Cerrar sesión**. En algunas resoluciones también aparece **Cerrar sesión** al pie del menú lateral.

## 3. Navegar por el centro de control

El menú principal tiene estas secciones:

| Sección | Uso |
|---|---|
| **Dashboard** | Resumen de robots, incidentes, eventos y actividad reciente. Usa **Actualizar datos** para volver a consultar la información. |
| **Robot Fleet** | Inventario de robots, estados y acceso al escáner. Permite buscar por ID/modelo/estado y alternar tabla o tarjetas. |
| **Incidents** | Registro de excepciones, búsqueda, filtros por prioridad, comentarios, asignaciones y resolución. |
| **Events Timeline** | Consulta de eventos por fecha/severidad y exportación de los resultados disponibles. |
| **Analytics** | Indicadores calculados con los registros que la aplicación logró cargar. |
| **System Diagnostics** | Resumen del acceso y estado de consulta de las tablas usadas por la aplicación. |
| **Configurations** | Parámetros del sistema y, según rol, administración de usuarios/permisos. |
| **Operations Data** | Vistas de obstáculos, categorías, alertas, asignaciones, comentarios, auditoría e historiales. |

En computadora, **Ctrl+K** abre el buscador de secciones y acciones. En tablet y celular, usa el menú lateral/compacto. La lista visible depende del tamaño de pantalla y de los permisos de la cuenta.

## 4. Consultar y administrar robots

1. Abre **Robot Fleet**.
2. Usa el buscador o el filtro de estado para localizar una unidad. En teléfono o tablet, cambia a **Tarjetas** si la tabla no resulta cómoda.
3. Selecciona un robot para ver su información.
4. Las cuentas con permisos de gestión (**admin** o **supervisor**) pueden usar **Añadir robot**, editar registros y actualizar el estado. Completa los campos solicitados y guarda.

El escáner solo permite elegir robots activos. Si no aparece el robot esperado, pide a una persona con permisos de gestión que lo registre o active.

## 5. Usar el escáner y enviar una excepción

### Abrir y elegir el robot

1. En **Robot Fleet**, pulsa **Escáner**.
2. En **Elige el robot**, selecciona el robot activo al que corresponde la inspección.
3. Pulsa **Usar este robot**.
4. En Android, acepta el permiso de cámara. En laptop, permite el acceso a la webcam y elige la cámara correcta si aparece el selector.
5. Pulsa **Activar cámara** si la vista previa no inicia por sí sola.

La cámara suele requerir una página HTTPS (o `localhost` durante desarrollo), permiso concedido y que ninguna otra aplicación la esté ocupando.

### Envío automático

- **Envío automático: activo** viene habilitado inicialmente y recuerda la preferencia en ese dispositivo.
- Cuando el detector mantiene una detección estable con suficiente confianza, el escáner intenta enviarla al dashboard. Incluye todas las categorías que el detector reconozca, incluida **Persona**; no significa que clasifique cualquier objeto.
- El estado del escáner indica si el reporte se está guardando, se guardó o falló. Espera la confirmación antes de cerrar la pantalla.
- Puedes pausar o reanudarlo con el mismo botón. Si se pausa, los reportes se pueden enviar manualmente.

### Reporte manual

1. Si quieres añadir contexto, escribe una descripción breve en **Describe la excepción (opcional)**.
2. Apunta la cámara al área y pulsa **Reportar detección al dashboard** cuando haya un objeto reconocido; si la IA no detecta nada, después de activar la cámara puedes pulsar **Reportar excepción manual al dashboard**.
3. Espera el mensaje de confirmación. El incidente aparecerá en **Incidents** cuando el backend lo acepte.

El reporte manual sirve cuando la IA todavía carga o no reconoce el objeto. No inventa una clasificación ni una distancia si no las pudo estimar.

### Avisos y revisión de riesgo

- **Avisos de revisión** controla el sonido y la vibración para propuestas críticas. Al desactivarlos, la advertencia visual sigue apareciendo.
- Una propuesta crítica del escáner no equivale a una alerta crítica confirmada. En **Incidents**, una cuenta **admin** o **supervisor** debe elegir **Confirmar riesgo** o **Descartar**.
- La distancia mostrada es una estimación monocular, no una medición exacta.

### Comprobar que se guardó

Busca el reporte reciente en **Incidents** y confirma que muestra el robot elegido, prioridad, estado y hora esperados. En laptop/Android, el estado de envío informa el resultado del guardado. Si aparece **No se guardó la excepción** o un error de base de datos, el reporte no debe considerarse confirmado; conserva el mensaje completo para soporte. El cliente puede reintentar algunos envíos, pero un reintento no es prueba de que el servidor lo haya guardado.

## 6. Registrar un incidente manualmente

1. Usa el botón rápido **Reportar incidente** o entra en **Incidents** y pulsa el mismo botón.
2. Selecciona el robot y completa título, descripción, prioridad y estado.
3. Pulsa **Guardar incidente**.
4. Comprueba que aparezca en el listado. Si no aparece, revisa el aviso y actualiza la lista.

Usa este formulario para sucesos que no proceden del escáner o para completar el registro manualmente. Evita duplicarlo si el reporte del escáner ya figura en la lista.

## 7. Dar seguimiento a incidentes

En **Incidents**:

- Busca por título, robot o descripción y filtra por prioridad.
- Pulsa **Comentario** para añadir contexto al incidente.
- Admin/supervisor puede pulsar **Asignar**, elegir un técnico activo, modificar el estado o resolver el caso.
- Las evidencias que tengan foto muestran **Ver foto**. La imagen puede requerir que Storage esté configurado y que la cuenta tenga acceso.
- Para una asignación nueva, el técnico puede abrir la campana en la barra superior, entrar en **Mis asignaciones** y pulsar el incidente para abrirlo.

## 8. Ajustes y permisos

- **admin:** gestiona usuarios/permisos y parámetros; también puede gestionar la operación.
- **supervisor:** puede gestionar robots, incidentes, asignaciones y parámetros operativos que permita el sistema.
- **technician:** consulta la operación y atiende incidentes según los permisos que tenga el proyecto.

En **Configurations**, una persona autorizada puede ajustar nombre/zona horaria y parámetros de alerta. Estos valores son parámetros de la aplicación; no controlan físicamente al robot ni sustituyen un sistema de seguridad.

Si el botón de administración no aparece, solicita al administrador del proyecto que revise tu rol y estado de cuenta.

## 9. Solución de problemas

| Síntoma | Qué revisar |
|---|---|
| No puedo entrar | Comprueba correo/contraseña, conexión y que la cuenta esté confirmada, aprobada y activa. |
| No aparecen robots | Pulsa **Actualizar datos**. Confirma que existen robots activos en el entorno configurado y que tu rol puede consultarlos. |
| El escáner no abre o la cámara queda negra | Concede permiso de cámara, cierra otras apps que la usen, revisa HTTPS y vuelve a abrir la vista. En laptop, selecciona otra webcam si está disponible. |
| La IA no reconoce el objeto | Mejora la iluminación, limpia la lente y mantén el objeto dentro del encuadre. Usa reporte manual para dejar constancia, sin atribuirle una clase no confirmada. |
| El reporte muestra error o no aparece en Incidents | Copia el mensaje completo, anota hora y robot seleccionado y comunícalo al soporte/admin. No supongas que quedó guardado solo porque el escáner lo reintentará. |
| No recibo una asignación | Pulsa la campana y actualiza datos; pide al supervisor que confirme la asignación al usuario correcto. Si persiste, puede faltar permiso de lectura en el backend. |
| No puedo ver/confirmar una propuesta crítica | Solo admin/supervisor puede confirmarla o descartarla. Si los controles no aparecen, consulta al administrador sobre permisos y migraciones del entorno. |

## 10. Límites de uso

El detector local reconoce categorías cotidianas y puede omitir maquinaria, herramientas u objetos poco comunes. La confianza y la distancia son aproximaciones sensibles a iluminación, cámara y posición. El escáner es una ayuda para registrar excepciones, no un detector certificado ni un sustituto de inspección humana, protocolos de seguridad o mecanismos de parada del robot.

Las operaciones requieren que el servicio y la base configurados estén disponibles y tengan las migraciones/permisos compatibles. Un APK compilado o una pantalla que muestra **Conectado** no reemplaza comprobar que un registro aparece en el backend autorizado.
