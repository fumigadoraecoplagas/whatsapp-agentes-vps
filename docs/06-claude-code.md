# 6. Encargos a Claude Code

El asistente contesta preguntas. Para trabajos que necesitan archivos y varios pasos (un afiche, un reporte en PDF, revisar una hoja de cálculo, ordenar datos) se los encarga a **Claude Code**, que corre en el VPS en modo no interactivo.

## El flujo

1. Alguien pide en el grupo: "@Bot haceme un afiche del horario de diciembre".
2. El asistente usa `encargar_a_code` y deja `encargos/{id}` con el pedido completo.
3. [`trabajador.js`](../trabajador-code/trabajador.js) lo toma, crea `/home/code/encargos/<id>/pedido.md` y lanza:

   ```
   sudo -u code -H claude -p "<instrucción>" --output-format json --max-turns 60 --permission-mode bypassPermissions
   ```

4. Claude Code trabaja en esa carpeta y entrega con `eco entregar "Listo" afiche.png`.
5. El trabajador sube el archivo, lo pone en la cola y el agente lo manda al grupo, citando el pedido original.

## El comando `eco`

[`eco`](../trabajador-code/eco) es lo único que Claude Code usa para salir de su carpeta. No tiene credenciales: escribe un JSON en un buzón y el trabajador lo despacha.

| Comando | Qué hace |
|---|---|
| `eco leer` | Muestra el pedido. |
| `eco avisar "Voy por la mitad"` | Mensaje de avance al grupo. |
| `eco entregar "Aquí está" archivo.png` | Entrega final. |
| `eco proponer '{...}'` | Propone un cambio de datos; Gerencia confirma con "sí", igual que en el asistente. |

## Por qué `bypassPermissions` es aceptable aquí

En modo no interactivo nadie puede aprobar cada comando, así que Claude Code corre sin pedir permiso. Eso es seguro **solo** por el aislamiento:

- El usuario `code` no puede leer `/home/wa`: ni sesiones de WhatsApp ni la credencial de la base de datos.
- No hay credenciales de la base de datos en su entorno. La única llave que ve es la de la API de Claude, que debe tener un **límite de gasto** propio.
- Cada encargo tiene tiempo máximo (15 min) y máximo de turnos.
- El trabajador solo sube archivos que estén dentro de la carpeta del encargo (revisa la ruta real, sin seguir enlaces).
- Cualquier cambio de datos termina en una propuesta que confirma una persona.

Si se quiere más aislamiento: un contenedor por encargo, o una lista de herramientas permitidas (`--allowedTools`) en lugar de `bypassPermissions`.

## Instrucciones

[`CLAUDE.md`](../trabajador-code/CLAUDE.md) en el home de `code` le dice a Claude Code cómo trabajar: cómo entregar, cómo escribir para el equipo, dónde están los recursos de marca. Ahí va todo lo que se aprende de los encargos anteriores ("los afiches van a 1080 px", "el logo va arriba a la izquierda").

## Costo

Un encargo simple (una imagen de perfil y un fondo de pantalla con el nombre de una persona) tardó 59 segundos y costó US$0,19 en una prueba real. El costo de cada encargo se guarda en el documento (`total_cost_usd` de la salida JSON).
