# 3. Sesiones de WhatsApp

## Varios números en un proceso

[`agente/agente.js`](../agente/agente.js) lee `cuentas.json` y abre un `Client` de whatsapp-web.js por número. Cada uno guarda su sesión en `sesiones/session-<numero>` con `LocalAuth`: al reiniciar no hay que volver a escanear.

```json
[
  { "numero": "50600000001", "nombre": "Bot de avisos", "grupos": true },
  { "numero": "50600000002", "nombre": "Ventas 1" }
]
```

`grupos: true` hace que ese número también guarde los mensajes de grupos. Para los números de ventas suele bastar con los chats individuales.

## Primera conexión

1. Arrancar el servicio.
2. El QR sale en la bitácora (`tail -f /home/wa/agente.log`).
3. En el teléfono: WhatsApp > Dispositivos vinculados > Vincular. El número queda como un "dispositivo" más, igual que WhatsApp Web en una computadora.

## Eventos que importan

| Evento | Qué hace el agente |
|---|---|
| `qr` | Avisa en la bitácora y marca la cuenta como `qr`. |
| `ready` | Marca `conectado` y empieza a escuchar su cola de salida. |
| `message_create` | Guarda el mensaje, propio o ajeno. Usar este y no `message`, que no incluye los propios. |
| `disconnected` | Deja de escuchar la cola. Si la razón es `LOGOUT`, espera un QR nuevo; si no, reintenta en un minuto. |

## Por qué se cae una sesión

| Causa | Cómo se ve | Qué hacer |
|---|---|---|
| Alguien cerró la sesión desde el teléfono | `LOGOUT` | Volver a escanear. |
| El teléfono estuvo apagado o sin internet 14 días | Pide QR | Volver a escanear. |
| Cambio de versión de WhatsApp Web | Errores al enviar o al leer | Actualizar `whatsapp-web.js`. |
| Memoria del servidor | El proceso muere, systemd lo levanta | Más memoria o menos números. |
| Proceso colgado | Nada en la bitácora | El vigía lo reinicia. |

Registrar cada caída con hora, causa y uso de memoria en ese momento ayuda mucho a saber si la culpa fue del teléfono, del servidor o de WhatsApp.

## Riesgo de bloqueo

whatsapp-web.js automatiza la versión web; no es una API oficial. WhatsApp puede restringir un número que:

- manda muchos mensajes a contactos que no lo tienen guardado,
- manda el mismo texto a muchos chats en poco tiempo,
- recibe muchos reportes de spam.

Para avisos internos y grupos de trabajo el riesgo es bajo. Para escribirle a clientes en volumen, usar la **API oficial de WhatsApp Business**, que tiene plantillas aprobadas y no depende de un navegador.
