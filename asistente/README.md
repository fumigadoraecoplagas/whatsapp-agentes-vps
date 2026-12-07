# Asistente

Función de Cloud Functions (v2) que contesta en los grupos. Ver [docs/05-asistente-ia.md](../docs/05-asistente-ia.md).

```bash
npm install
firebase functions:secrets:set ANTHROPIC_API_KEY   # se pega la llave, no queda en el repo
firebase deploy --only functions:asistente
```

Necesita un índice compuesto en `mensajes`: `chatId` ascendente, `fecha` descendente (la consola de Firebase da el enlace para crearlo la primera vez que falla).

Configuración en el documento `config/asistente`:

```json
{
  "activo": true,
  "bot": "50600000001",
  "grupos": ["1203630000000000@g.us"],
  "gerencia": ["50600000009@c.us"],
  "modelo": "claude-sonnet-5-5",
  "sinEtiqueta": false,
  "reglas": []
}
```

Se cambia sin desplegar: apagar el bot es poner `activo` en `false`.
