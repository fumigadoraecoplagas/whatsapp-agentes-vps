# 5. Asistente de IA en los grupos

[`asistente/`](../asistente) es una función en la nube que se dispara con cada mensaje guardado.

## Cuándo contesta

1. El mensaje llegó al número del bot.
2. El chat está en la lista de grupos habilitados (`config/asistente.grupos`).
3. Lo etiquetaron (`@Bot`), o el grupo está configurado para contestar todo (`sinEtiqueta`).

Conviene empezar en **un solo grupo, solo con Gerencia**. Cuando las respuestas son buenas, se abre a más.

## Herramientas

La IA no tiene acceso libre a la base de datos. Tiene herramientas con nombre y con límites:

| Tipo | Ejemplos | Regla |
|---|---|---|
| Consulta | `citas_del_dia`, `consultar` | Solo leen. Colecciones permitidas en una lista. Máximo de filas. |
| Propuesta | `proponer_cambio` | Escribe en `propuestas`, nunca en el dato. Campos sensibles prohibidos. |
| Encargo | `encargar_a_code` | Deja un pedido para Claude Code. |
| Memoria | `aprender_regla` | Gerencia le enseña conceptos del negocio. |

**Cada herramienta debe usar el mismo criterio que el reporte o la pantalla que ya existe.** Si el reporte de ventas cuenta de una manera y el bot de otra, el equipo deja de confiar en el bot el primer día. Lo más común: una herramienta genérica de consulta da números distintos al reporte oficial porque no sabe las reglas (qué cuenta como venta, qué estados se excluyen). La solución es una herramienta específica que llame a la misma función del reporte.

## Propuesta y confirmación

```
"@Bot pasá la cita de Ana a las 10"
  -> propuestas/{id}  { antes: {hora: '8:00'}, campos: {hora: '10:00'}, estado: pendiente, vence: +15 min }
  -> el bot responde "Propongo mover la cita de Ana de 8:00 a 10:00. Respondé sí citando este mensaje."
"sí" (citando)
  -> transacción: aplica los campos, marca quién confirmó, propuesta = aplicada
```

- Solo confirman los números de `config/asistente.gerencia`.
- La propuesta vence en 15 minutos: un "sí" de mañana a una propuesta de ayer no aplica nada.
- El documento cambiado guarda `ultimaEdicion` con quién confirmó y qué propuesta fue. Todo cambio hecho por IA queda rastreable.

## Reglas aprendidas

"@Bot aprendé que una venta de calle es la que vende el técnico en la visita" guarda la frase en `config/asistente.reglas`. Las reglas entran en cada conversación y mandan sobre todo lo demás. Es la forma más rápida de corregir al bot sin tocar código.

## Contexto

El bot ve los últimos 14 mensajes del grupo. Eso le permite entender "eso", "el de ayer", "a ella también".

## Audios, fotos y PDF

Extensiones que valen la pena:

- **Audio**: el agente sube la nota de voz a un almacenamiento, la función la transcribe y la trata como texto. La respuesta puede salir también como nota de voz con un servicio de texto a voz.
- **Imagen o PDF**: se pasan a Claude como bloques de imagen o documento ("¿qué dice esta factura?").

## Medir

Cada respuesta se guarda en `registro_asistente` con pregunta, respuesta y tokens. Revisar las primeras 20 a 30 respuestas a mano enseña más que cualquier prueba. Después, una batería de preguntas con la respuesta esperada que se corre antes de cada cambio al prompt o a las herramientas.
