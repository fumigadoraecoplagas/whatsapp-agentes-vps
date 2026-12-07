// Agente de WhatsApp: una sesión de WhatsApp Web por número, todas en un proceso.
//
//   node agente.js
//
// Variables de entorno:
//   CUENTAS     ruta a cuentas.json            (por defecto ./cuentas.json)
//   SESIONES    carpeta de sesiones            (por defecto ./sesiones)
//   LATIDO      archivo que el vigía revisa    (por defecto ./latido.txt)
//   GOOGLE_APPLICATION_CREDENTIALS  credencial de la base de datos (fuera del repo)

const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-terminal');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const { guardarMensaje, estadoCuenta, escucharSalida } = require('./lib/almacen');

const CUENTAS = process.env.CUENTAS || path.join(__dirname, 'cuentas.json');
const SESIONES = process.env.SESIONES || path.join(__dirname, 'sesiones');
const LATIDO = process.env.LATIDO || path.join(__dirname, 'latido.txt');

const cuentas = JSON.parse(fs.readFileSync(CUENTAS, 'utf8'));
const log = (numero, ...a) => console.log(new Date().toISOString(), `[${numero}]`, ...a);

// Arrancar las sesiones de una en una. Abrir 8 navegadores a la vez dispara la
// memoria y la CPU del VPS y WhatsApp tarda más en sincronizar todas.
async function arrancar() {
  for (const cuenta of cuentas) {
    iniciarSesion(cuenta);
    await new Promise((r) => setTimeout(r, 20_000));
  }
}

function iniciarSesion({ numero, grupos = false }) {
  const client = new Client({
    // LocalAuth guarda la sesión en disco: al reiniciar no hay que escanear el QR.
    authStrategy: new LocalAuth({ clientId: numero, dataPath: SESIONES }),
    puppeteer: {
      // Con Xvfb el navegador corre "con pantalla" virtual; WhatsApp Web se porta
      // mejor así que en headless puro. Ver docs/02-servidor.md.
      headless: false,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run'],
    },
  });

  let pararSalida = null;

  client.on('qr', (qr) => {
    log(numero, 'pide escanear QR');
    qrcode.generate(qr, { small: true });
    estadoCuenta(numero, { estado: 'qr' });
  });

  client.on('ready', async () => {
    log(numero, 'conectado');
    await estadoCuenta(numero, { estado: 'conectado' });
    // La cola se escucha solo cuando la sesión está lista.
    pararSalida = escucharSalida(numero, (doc) => enviar(client, doc));
  });

  // message_create incluye los mensajes propios (enviados desde el teléfono o por
  // la cola), así la base de datos refleja la conversación completa.
  client.on('message_create', async (msg) => {
    try {
      if (msg.from === 'status@broadcast') return;
      const chatId = msg.fromMe ? msg.to : msg.from;
      if (chatId.endsWith('@g.us') && !grupos) return;
      await guardarMensaje(numero, {
        id: msg.id._serialized,
        chatId,
        deMi: msg.fromMe,
        autor: msg.author || msg.from,
        tipo: msg.type,
        texto: msg.body || '',
        citado: msg.hasQuotedMsg ? (await msg.getQuotedMessage()).id._serialized : null,
        menciones: msg.mentionedIds || [],
        fecha: new Date(msg.timestamp * 1000),
      });
    } catch (e) {
      log(numero, 'no se pudo guardar un mensaje:', e.message);
    }
  });

  client.on('auth_failure', (m) => {
    log(numero, 'falló la autenticación:', m);
    estadoCuenta(numero, { estado: 'error', detalle: String(m) });
  });

  client.on('disconnected', async (razon) => {
    log(numero, 'desconectado:', razon);
    if (pararSalida) pararSalida();
    await estadoCuenta(numero, { estado: 'desconectado', detalle: String(razon) });
    // LOGOUT = alguien cerró la sesión desde el teléfono: hay que volver a escanear.
    // Cualquier otra razón: reintentar en un minuto.
    if (razon !== 'LOGOUT') {
      setTimeout(() => client.initialize().catch((e) => log(numero, e.message)), 60_000);
    }
  });

  client.initialize().catch((e) => log(numero, 'no arrancó:', e.message));
}

// Un documento de la cola: { de, para, texto?, mediaUrl?, citar?, menciones? }
async function enviar(client, doc) {
  const opciones = {};
  if (doc.citar) opciones.quotedMessageId = doc.citar;
  if (doc.menciones) opciones.mentions = doc.menciones;

  if (doc.mediaUrl) {
    const media = await MessageMedia.fromUrl(doc.mediaUrl, { unsafeMime: true });
    if (doc.texto) opciones.caption = doc.texto;
    if (doc.comoNotaDeVoz) opciones.sendAudioAsVoice = true;
    const m = await client.sendMessage(doc.para, media, opciones);
    return m.id._serialized;
  }
  const m = await client.sendMessage(doc.para, doc.texto, opciones);
  return m.id._serialized;
}

// Latido: el vigía (systemd timer) reinicia el servicio si este archivo deja de
// actualizarse. Cubre el caso de un proceso vivo pero colgado.
setInterval(() => fs.writeFileSync(LATIDO, new Date().toISOString()), 60_000);

process.on('unhandledRejection', (e) => console.error('promesa sin manejar:', e));

arrancar();
