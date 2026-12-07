# WhatsApp + agentes de IA en un VPS

Arquitectura de referencia para que una empresa pequeña tenga:

1. **Varios números de WhatsApp** conectados 24/7 en un servidor propio (VPS), cada uno con su sesión.
2. **Una cola de salida**: cualquier sistema (CRM, reportes, alertas) manda mensajes escribiendo un documento, sin tocar WhatsApp.
3. **Un asistente de IA en los grupos** que contesta con datos reales del negocio y **propone** cambios que una persona confirma con un "sí".
4. **Un trabajador con Claude Code** que recibe encargos más grandes desde el chat (un afiche, un reporte, una corrección) y entrega el resultado en el mismo grupo.

Es una versión **ilustrativa** de un sistema que corre en producción: los nombres, colecciones y reglas son genéricos, no hay credenciales ni datos de ninguna empresa. El código está pensado para leerse y adaptarse, no para copiar y desplegar sin revisar.

```mermaid
flowchart LR
  subgraph VPS["VPS (Ubuntu)"]
    A["agente<br/>whatsapp-web.js<br/>1 sesión por número"]
    T["trabajador-code<br/>Claude Code<br/>usuario sin llaves"]
    V["vigía + reinicio nocturno<br/>(systemd timers)"]
  end
  subgraph Nube["Base de datos (Firestore u otra)"]
    E[("mensajes<br/>entrantes")]
    S[("cola de salida")]
    P[("propuestas")]
    C[("encargos")]
  end
  F["asistente IA<br/>(función en la nube)"]
  WA(("WhatsApp"))

  WA <--> A
  A -- guarda --> E
  E -- dispara --> F
  F -- responde --> S
  F -- propone --> P
  F -- encarga --> C
  C --> T
  T -- entrega --> S
  S --> A
  V -. vigila .-> A
```

## Contenido

| | |
|---|---|
| [docs/01-arquitectura.md](docs/01-arquitectura.md) | Las piezas, por qué están separadas y cómo hablan entre sí. |
| [docs/02-servidor.md](docs/02-servidor.md) | El VPS: tamaño, usuarios, Chrome sin pantalla, systemd. |
| [docs/03-sesiones-whatsapp.md](docs/03-sesiones-whatsapp.md) | Varios números en un proceso, reconexión, vigía y memoria. |
| [docs/04-cola-de-salida.md](docs/04-cola-de-salida.md) | Mandar mensajes escribiendo un documento. Estados y reintentos. |
| [docs/05-asistente-ia.md](docs/05-asistente-ia.md) | Herramientas de solo lectura, propuestas con confirmación, reglas aprendidas. |
| [docs/06-claude-code.md](docs/06-claude-code.md) | Encargos a Claude Code desde el chat, con un usuario aislado. |
| [docs/07-seguridad.md](docs/07-seguridad.md) | Qué puede tocar cada pieza y qué no. |
| [docs/08-operacion.md](docs/08-operacion.md) | Caídas típicas, costos y lo que conviene medir. |

| Carpeta | Qué hay |
|---|---|
| [`agente/`](agente) | Proceso Node que mantiene las sesiones, guarda lo que entra y despacha la cola de salida. |
| [`despliegue/`](despliegue) | Unidades systemd (agente, vigía, reinicio nocturno, trabajador) e instalador. |
| [`asistente/`](asistente) | Función en la nube: Claude con herramientas, propuestas y confirmación. |
| [`trabajador-code/`](trabajador-code) | Toma encargos, corre Claude Code con límites y entrega con el comando `eco`. |

## Antes de usarlo

- **whatsapp-web.js no es oficial.** Automatiza WhatsApp Web con un navegador. Sirve para números propios del equipo (avisos internos, grupos de trabajo), pero WhatsApp puede bloquear un número que manda mucho o a desconocidos. Para hablar con clientes a escala, usar la **API oficial de WhatsApp Business (Cloud API)**.
- Todo cambio de datos pasa por una confirmación humana. Es la decisión de diseño más importante del repositorio.
- No hay credenciales en ningún archivo. Las que el código necesita se leen de variables de entorno o de un gestor de secretos (ver [seguridad](docs/07-seguridad.md)).

## Autor y licencia

Pablo Paniagua. Código y documentación bajo licencia [MIT](LICENSE).
