# 8. Operación

## Lo que pasa en la práctica

| Situación | Qué se ve | Qué hacer |
|---|---|---|
| Un número no manda | Mensajes en `pendiente` que no avanzan | Ver `cuentas/{numero}.estado`. Si es `qr`, escanear. |
| Todos los números lentos | Memoria alta | Reinicio del agente; si se repite, más memoria. |
| El bot contesta mal un número | Respuesta distinta al reporte | La herramienta no usa el criterio del reporte. Corregir la herramienta, no el prompt. |
| El bot no entiende un término | "No encontré..." | Enseñar una regla: "@Bot aprendé que...". |
| Un encargo no entrega | `encargos/{id}.estado = fallido` | Ver la carpeta del encargo y la bitácora del trabajador. |
| WhatsApp actualizó su web | Errores nuevos en todos los números | Actualizar `whatsapp-web.js` y reiniciar. |

## Qué medir

- **Por número**: estado, último latido, caídas por día y su causa.
- **Cola**: pendientes con más de 5 minutos, errores del día.
- **Asistente**: respuestas por día, tokens, preguntas que terminaron en "no sé".
- **Encargos**: tiempo y costo por encargo, fallidos.

Un aviso al grupo de administración cuando un número lleva más de 10 minutos desconectado evita enterarse por un cliente.

## Costos de referencia

| Rubro | Orden de magnitud |
|---|---|
| VPS de 12 GB | US$40 a 50 al mes |
| Asistente (modelo intermedio, decenas de preguntas al día) | Pocos dólares al mes |
| Encargo simple a Claude Code | Centavos a menos de un dólar |
| Base de datos y funciones | Depende del volumen de mensajes; guardar solo lo necesario |

## Ideas para crecer

- **Resumen diario**: a las 7:00 el bot manda a Gerencia cómo arranca el día, con las mismas herramientas.
- **Vigilancias**: "avisame cuando llegue el técnico a la cita de Ana", con un cron que revisa cada 5 minutos.
- **Recados**: "decile a Kevin que pase por bodega" se convierte en una propuesta de mensaje que Gerencia confirma.
- **Respuestas por voz**: notas de voz de entrada y salida para quien prefiere hablar.
