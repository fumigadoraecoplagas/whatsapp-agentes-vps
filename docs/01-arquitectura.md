# 1. Arquitectura

## La idea

WhatsApp es donde el equipo ya trabaja. En lugar de pedirle a la gente que abra otra aplicación, el sistema entra a WhatsApp: manda los avisos, lee lo que se pide y contesta ahí mismo.

Hay cuatro piezas y una sola regla de comunicación entre ellas: **nadie se llama directo, todos escriben y leen documentos en la base de datos.**

| Pieza | Dónde corre | Qué hace | Qué NO hace |
|---|---|---|---|
| Agente | VPS, usuario `wa` | Mantiene las sesiones, guarda lo que entra, manda lo que está en la cola. | No decide nada. No tiene IA. |
| Cola de salida | Base de datos | Cualquier sistema deja un mensaje para mandar. | |
| Asistente | Función en la nube | Lee mensajes de grupos habilitados, consulta datos, contesta, propone cambios. | No cambia datos sin un "sí". |
| Trabajador | VPS, lanza Claude Code como usuario `code` | Hace encargos de varios pasos y entrega por la cola. | No ve credenciales, ni sesiones, ni la base de datos. |

## Por qué separado

- **El agente es frágil** (un navegador por número, sesiones que se caen). Si lleva lógica de negocio, cada cambio obliga a reiniciarlo y los números quedan unos minutos sin servicio. Separado, el asistente se cambia y se despliega sin tocar WhatsApp.
- **La cola desacopla.** El CRM, un reporte programado o una alerta solo escriben `{ de, para, texto }`. No necesitan saber dónde ni cómo corre WhatsApp. Si el agente está caído, los mensajes esperan y salen al volver.
- **La IA nunca tiene la última palabra en datos.** El asistente y el trabajador proponen; una persona confirma. Con eso, un error de la IA cuesta un mensaje de más, no un dato dañado.

## Un pedido de punta a punta

```mermaid
sequenceDiagram
  participant G as Gerencia (WhatsApp)
  participant A as Agente (VPS)
  participant DB as Base de datos
  participant IA as Asistente
  participant C as Claude Code

  G->>A: "@Bot ¿cuántas citas hay mañana?"
  A->>DB: mensajes/{id}
  DB->>IA: dispara la función
  IA->>DB: consulta (solo lectura)
  IA->>DB: salida/{id} con la respuesta
  DB->>A: cola
  A->>G: "Mañana hay 42 citas..."

  G->>A: "@Bot pasá la cita de Ana a las 10"
  A->>DB: mensajes/{id}
  IA->>DB: propuestas/{id} pendiente + respuesta
  A->>G: "Propongo mover... respondé sí"
  G->>A: "sí" (citando)
  IA->>DB: aplica en una transacción

  G->>A: "@Bot haceme un afiche para el lunes"
  IA->>DB: encargos/{id}
  DB->>C: el trabajador lo toma
  C->>DB: eco entregar afiche.png
  A->>G: afiche
```

## Colecciones de ejemplo

| Colección | Quién escribe | Quién lee |
|---|---|---|
| `mensajes` | agente | asistente, pantallas del CRM |
| `salida` | asistente, trabajador, CRM, reportes | agente |
| `cuentas` | agente | panel de estado |
| `propuestas` | asistente, trabajador | asistente (al confirmar) |
| `encargos` | asistente | trabajador |
| `config/asistente` | personas (consola) | asistente |

Con Firestore, los disparadores y `onSnapshot` vienen hechos. Con Postgres se logra lo mismo con `LISTEN/NOTIFY` o una tabla de cola con `SELECT ... FOR UPDATE SKIP LOCKED`.
