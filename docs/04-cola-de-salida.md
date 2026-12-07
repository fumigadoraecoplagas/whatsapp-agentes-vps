# 4. Cola de salida

## Mandar un mensaje = escribir un documento

```js
await db.collection('salida').add({
  de: '50600000001',          // qué número lo manda
  para: '1203630000000000@g.us', // chat o grupo
  texto: 'Reporte de las 10:00 listo',
  mediaUrl: null,             // imagen, PDF o audio (URL accesible)
  comoNotaDeVoz: false,
  citar: null,                // id de WhatsApp del mensaje a citar
  menciones: [],              // ['50600000002@c.us'] para etiquetar
  estado: 'pendiente',
  creado: new Date(),
});
```

Cualquier sistema puede hacerlo: el CRM cuando se agenda una cita, un reporte programado, una alerta, el asistente o el trabajador de Claude Code.

## Estados

```
pendiente -> enviando -> enviado
                     \-> pendiente (reintento, hasta 3) -> error
```

- **`enviando` se toma en una transacción.** Si por un reinicio hubiera dos procesos escuchando, solo uno gana y el mensaje no sale dos veces.
- **`enviado` guarda `idWa`**, el id del mensaje en WhatsApp. Sirve para saber a qué responde alguien cuando cita ese mensaje (así funcionan las confirmaciones del asistente).
- **`error` queda a la vista** con el motivo. No se reintenta para siempre: un mensaje que falla 3 veces necesita que alguien lo mire.

## Lo que conviene agregar

- **Ritmo.** Un envío masivo (un aviso a 40 grupos) debería salir con unos segundos entre mensajes, no todo junto.
- **Horario.** Un aviso automático a las 11 p. m. molesta. La cola puede tener `noAntes` y el agente respetarlo.
- **Panel.** Una pantalla con los `error` del día evita que los fallos pasen sin que nadie se entere.
- **Confirmación de entrega.** `enviado` significa que salió del servidor, no que llegó. whatsapp-web.js expone el `ack` (1 enviado, 2 recibido, 3 leído) con el evento `message_ack`; guardarlo permite saber si llegó.
