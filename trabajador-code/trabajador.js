// Trabajador de encargos: toma encargos/{id}, corre Claude Code como el usuario
// "code" en una carpeta propia y despacha lo que Claude Code deja con `eco`.
//
// Por qué así: el usuario "code" no tiene credenciales de la base de datos ni de
// WhatsApp. Para entregar, `eco` solo escribe archivos JSON en la carpeta del
// encargo (buzón). Este proceso, que sí tiene la credencial, los lee y los pasa
// a la cola de salida. Claude Code nunca toca la base de datos directo.
//
// Variables (en /etc/trabajador-code.env, fuera del repo):
//   GOOGLE_APPLICATION_CREDENTIALS, BUCKET, BOT (número que entrega),
//   ANTHROPIC_API_KEY (llave con límite de gasto, solo para Claude Code)

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const admin = require('firebase-admin');

admin.initializeApp({ storageBucket: process.env.BUCKET });
const db = admin.firestore();
const bucket = admin.storage().bucket();

const RAIZ = '/home/code/encargos';
const MINUTOS = Number(process.env.MINUTOS || 15);
const MAX_TURNOS = Number(process.env.MAX_TURNOS || 60);
let ocupado = false;

// Mismo criterio que asistente/herramientas.js.
const PERMITIDAS = new Set(['citas', 'tareas']);
const PROHIBIDOS = new Set(['monto', 'precio', 'permisos', 'salario', 'historial', 'uid']);

db.collection('encargos').where('estado', '==', 'pendiente').onSnapshot((snap) => {
  for (const c of snap.docChanges()) if (c.type === 'added') tomar(c.doc.ref);
});

async function tomar(ref) {
  if (ocupado) return setTimeout(() => tomar(ref), 30_000); // uno a la vez
  const enc = await db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    if (d.get('estado') !== 'pendiente') return null;
    tx.update(ref, { estado: 'trabajando', inicio: new Date() });
    return { id: d.id, ...d.data() };
  });
  if (!enc) return;
  ocupado = true;
  try {
    await correr(enc);
  } finally {
    ocupado = false;
  }
}

async function correr(enc) {
  const dir = path.join(RAIZ, enc.id);
  const buzon = path.join(dir, '.eco');
  fs.mkdirSync(buzon, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pedido.md'), `# Encargo ${enc.id}\n\nPidió: ${enc.pidio}\n\n${enc.pedido}\n`);
  spawnSync('chown', ['-R', 'code:code', dir]);

  const prompt = `Hay un encargo en pedido.md. Leelo, hacé el trabajo en esta carpeta y entregalo con \`eco entregar\`. ` +
    `Si vas a tardar, avisá con \`eco avisar\`. Si hace falta cambiar datos, usá \`eco proponer\`; nunca los cambies vos.`;

  // sudo -u code: Claude Code corre sin acceso a /home/wa ni a las credenciales.
  const hijo = spawn('sudo', [
    '-u', 'code', '-H', 'env', `ANTHROPIC_API_KEY=${process.env.ANTHROPIC_API_KEY}`, `ECO_BUZON=${buzon}`,
    'claude', '-p', prompt,
    '--output-format', 'json',
    '--max-turns', String(MAX_TURNOS),
    '--permission-mode', 'bypassPermissions', // seguro solo porque el usuario está aislado
  ], { cwd: dir });

  let salida = '';
  hijo.stdout.on('data', (d) => { salida += d; });
  const despachador = setInterval(() => despachar(enc, buzon), 5_000);
  const limite = setTimeout(() => hijo.kill('SIGTERM'), MINUTOS * 60_000);

  const codigo = await new Promise((r) => hijo.on('close', r));
  clearInterval(despachador);
  clearTimeout(limite);
  await despachar(enc, buzon);

  let costo = null;
  try { costo = JSON.parse(salida).total_cost_usd; } catch { /* salida no JSON */ }
  const entregado = fs.existsSync(path.join(buzon, '.entregado'));
  await db.collection('encargos').doc(enc.id).update({
    estado: entregado ? 'entregado' : 'fallido',
    codigo, costo, fin: new Date(),
  });
  if (!entregado) await cola(enc, 'No pude terminar este encargo. Ya quedó registrado para revisarlo.');
}

// Lee los JSON que dejó `eco` y los convierte en mensajes o propuestas.
async function despachar(enc, buzon) {
  const archivos = fs.readdirSync(buzon).filter((f) => f.endsWith('.json')).sort();
  for (const f of archivos) {
    const ruta = path.join(buzon, f);
    const orden = JSON.parse(fs.readFileSync(ruta, 'utf8'));
    fs.renameSync(ruta, ruta + '.hecho');

    if (orden.tipo === 'avisar') await cola(enc, orden.texto);

    if (orden.tipo === 'entregar') {
      let mediaUrl = null;
      if (orden.archivo) mediaUrl = await subir(enc, path.join(path.dirname(buzon), orden.archivo));
      await cola(enc, orden.texto, mediaUrl);
      fs.writeFileSync(path.join(buzon, '.entregado'), '');
    }

    if (orden.tipo === 'proponer') {
      // Igual que el asistente: queda pendiente y Gerencia confirma con "sí".
      const c = orden.cambio || {};
      const prohibidos = Object.keys(c.campos || {}).filter((k) => PROHIBIDOS.has(k));
      if (!PERMITIDAS.has(c.coleccion) || !c.docId || prohibidos.length) {
        await cola(enc, `No puedo proponer ese cambio (${c.coleccion || 'sin colección'}).`);
        continue;
      }
      const ref = await db.collection('propuestas').add({
        tipo: 'cambio', coleccion: c.coleccion, docId: c.docId, campos: c.campos, resumen: c.resumen, chatId: enc.chatId, pidio: 'claude-code',
        estado: 'pendiente', vence: new Date(Date.now() + 15 * 60_000), creado: new Date(),
      });
      await cola(enc, `Propuesta: ${c.resumen}\nRespondé "sí" citando este mensaje para aplicarla.`, null, [ref.id]);
    }
  }
}

async function subir(enc, archivo) {
  // No seguir enlaces: el archivo tiene que estar dentro de la carpeta del encargo.
  const real = fs.realpathSync(archivo);
  if (!real.startsWith(path.join(RAIZ, enc.id) + path.sep)) throw new Error('archivo fuera del encargo');
  const destino = `encargos/${enc.id}/${path.basename(real)}`;
  await bucket.upload(real, { destination: destino });
  const [url] = await bucket.file(destino).getSignedUrl({ action: 'read', expires: Date.now() + 7 * 864e5 });
  return url;
}

function cola(enc, texto, mediaUrl = null, propuestas = []) {
  return db.collection('salida').add({
    de: process.env.BOT, para: enc.chatId, texto, mediaUrl, citar: enc.citar || null,
    propuestas, estado: 'pendiente', origen: `encargo:${enc.id}`, creado: new Date(),
  });
}

function spawnSync(cmd, args) {
  require('child_process').spawnSync(cmd, args, { stdio: 'ignore' });
}
