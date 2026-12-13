# Escáner en laptop y Android

## Flujo vigente

- En **Robot Fleet**, el usuario selecciona un robot activo y pulsa **Escáner**.
- En laptop se abre `src/assets/scanner.html` en modo `#laptop`; el usuario elige la webcam disponible (integrada o USB) y permite el acceso a cámara.
- En Android, Capacitor abre el mismo escáner en modo `#android`, solicita la cámara del dispositivo y empieza con la trasera. El flujo no necesita pulsar **Vincular celular** ni introducir un código.
- El escáner puede reportar automáticamente detecciones de objetos. El dashboard recibe el reporte y llama al RPC transaccional `record_scanner_report_bundle`.
- El reporte crea incidente, obstáculo y evento enlazados; solo prioridad `Critical` crea una alerta. La evidencia queda en el bucket privado y se solicita una URL firmada al abrir la foto del incidente.

El usuario confirmó que las migraciones `202612020002_incident_evidence.sql` y `202612030001_scanner_report_bundle.sql` están aplicadas en `exceptionops-dev`. `npm run build`, `npx cap sync android` y `assembleDebug` terminaron correctamente; aún hace falta probar permisos, cámara y lectura de los registros en un dispositivo físico.

## Lista de aceptación en laptop

1. Inicia sesión con una cuenta de técnico de prueba y confirma que tenga perfil activo.
2. Ten un robot de prueba activo y pulsa **Escáner**.
3. Permite la cámara integrada; si hay webcam USB, selecciónala y confirma que cambia el video.
4. Presenta una persona y objetos de prueba (caja, libro, zapato) de uno en uno. El producto debe etiquetar solo **Persona** u **Objeto**.
5. Confirma un reporte automático de objeto y verifica el ACK de guardado y que no se duplique.
6. En **Incidents**, abre el incidente para ver la foto. Comprueba que no aparezca hasta abrir la tarjeta.
7. Verifica que el mismo incidente aparezca en **Operations Data**, **Events Timeline** y **Alerts** solo si su prioridad fue crítica.
8. Asigna un incidente distinto al técnico de prueba; en la sesión de ese técnico, confirma la notificación de asignación y que abra el incidente correcto.
9. Cambia el estado del obstáculo y revisa el historial de estado. Reconoce o resuelve una alerta de prueba si se generó.

## Lista de aceptación en Android

1. Instala el APK de depuración y abre la app con una cuenta de prueba activa.
2. Selecciona un robot y toca **Escáner**. La interfaz debe mostrar el escáner, no el control de vincular teléfono.
3. Acepta la solicitud de cámara; confirma que se vea la cámara trasera y que el control de giro funcione.
4. Repite un reporte de objeto y comprueba el ACK y las secciones enlazadas en Supabase/dashboard.
5. Repite la prueba en diferentes orientaciones y tamaños de pantalla, y confirma que cerrar el escáner detenga la cámara.

## Interpretación de resultados y seguridad

Usa una cinta métrica y anota la distancia real (por ejemplo 1, 2, 5 y 10 metros), la clase visible, la etiqueta, la confianza/rango mostrados, la prioridad y si el registro llegó una sola vez. Repite con iluminación normal y baja, fondo despejado y fondo concurrido. La cámara monocular no da una distancia física precisa; objetos parcialmente ocultos o pequeños/industriales pueden no detectarse.

El modelo COCO-SSD no reconoce de forma fiable maquinaria pesada o taladros. La prueba puede revelar falsos positivos/negativos, pero no certifica seguridad. Para evaluar maquinaria de riesgo hace falta acordar clases, recopilar/etiquetar imágenes del entorno y validar un modelo especializado. No se debe conectar el detector a control autónomo ni depender de él como sistema único de prevención.

## Emparejamiento celular legado

La función/código de emparejamiento celular queda fuera del flujo actual pedido por el usuario. No es requisito para laptop o APK Android. No desplegar una nueva integración de emparejamiento para esta etapa. La integración Arduino y `ingest-sensor-data` también permanece en pausa.
