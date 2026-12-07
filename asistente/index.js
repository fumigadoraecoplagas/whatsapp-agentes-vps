// Asistente de IA en los grupos de WhatsApp (Cloud Functions v2 + Firestore).
//
// Flujo:
//   1. El agente del VPS guarda cada mensaje en mensajes/{id}.
//   2. Esta función se dispara, decide si le toca contestar y llama a Claude con
//      herramientas (herramientas.js).
//   3. La respuesta va a la cola salida/{id}; el agente la manda por WhatsApp.
//   4. Si Gerencia responde "sí" citando una propuesta, se aplica en una transacción.
//
// Configuración en config/asistente (se cambia sin desplegar):
//   { activo, bot: "506...", grupos: ["...@g.us"], gerencia: ["506...@c.us"],
//     modelo, sinEtiqueta, reglas: [{texto, por, fecha}] }

const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const Anthropic = require('@anthropic-ai/sdk');
const { DEFINICIONES, ejecutar } = require('./herramientas');

admin.initializeApp();
const db = admin.firestore();
const CLAUDE_KEY = defineSecret('ANTHROPIC_API_KEY'); // en el gestor de secretos, nunca en el código

const MAX_VUELTAS = 12;
const SI = /^\s*(s[ií]|confirmo|dale)\s*[.!]*\s*$/i;

exports.asistente = onDocumentCreated(
  { document: 'mensajes/{id}', secrets: [CLAUDE_KEY], memory: '512MiB', timeoutSeconds: 300 },
  async (event) => {
    const m = event.data.data();
    const cfg = (await db.doc('config/asistente').get()).data() || {};

    // ¿Le toca? Solo el número del bot, solo grupos habilitados, nunca sus propios mensajes.
    if (!cfg.activo || m.numero !== cfg.bot || m.deMi) return;
    if (!(cfg.grupos || []).includes(m.chatId)) return;

    const esGerencia = (cfg.gerencia || []).includes(m.autor);
    const ctx = { chatId: m.chatId, autor: m.autor, mensajeId: m.id, esGerencia };

    // Confirmaciones: "sí" citando la propuesta del bot.
    if (SI.test(m.texto) && m.citado) {
      if (!esGerencia) return responder(cfg, ctx, 'Solo Gerencia puede confirmar cambios.');
      return responder(cfg, ctx, await confirmar(m.citado, m.autor));
    }

    const mencionado = (m.menciones || []).includes(`${cfg.bot}@c.us`);
    if (!mencionado && !cfg.sinEtiqueta) return;

    const respuesta = await pensar(cfg, ctx, m);
    await responder(cfg, ctx, respuesta.texto, respuesta.propuestas);
  },
);

async function pensar(cfg, ctx, m) {
  const claude = new Anthropic({ apiKey: CLAUDE_KEY.value() });

  // Contexto: los últimos mensajes del grupo, para entender "eso", "el de ayer"...
  const previos = await db.collection('mensajes')
    .where('chatId', '==', m.chatId).orderBy('fecha', 'desc').limit(14).get();
  const historial = previos.docs.reverse()
    .map((d) => `${d.get('deMi') ? 'Asistente' : d.get('autor')}: ${d.get('texto')}`).join('\n');

  const reglas = (cfg.reglas || []).map((r) => `- ${r.texto}`).join('\n');
  const system = [
    'Sos el asistente interno de la empresa en WhatsApp. Contestás corto, con datos de las herramientas, nunca inventados.',
    'Para cambiar algo usás proponer_cambio: queda pendiente hasta que Gerencia diga "sí". Nunca digas que ya lo cambiaste.',
    'Si el pedido necesita archivos, diseño o varios pasos, usá encargar_a_code.',
    `Hoy es ${new Date().toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' })}.`,
    reglas && `Reglas que Gerencia te enseñó (mandan sobre todo lo demás):\n${reglas}`,
  ].filter(Boolean).join('\n\n');

  const messages = [{ role: 'user', content: `Conversación reciente:\n${historial}\n\nMensaje a contestar: ${m.texto}` }];
  const propuestas = [];

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    const r = await claude.messages.create({
      model: cfg.modelo || 'claude-sonnet-5-5',
      max_tokens: 2000,
      system,
      tools: DEFINICIONES,
      messages,
    });
    messages.push({ role: 'assistant', content: r.content });

    if (r.stop_reason !== 'tool_use') {
      const texto = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      await db.collection('registro_asistente').add({ ...ctx, pregunta: m.texto, texto, uso: r.usage, fecha: new Date() });
      return { texto, propuestas };
    }

    const resultados = [];
    for (const b of r.content.filter((x) => x.type === 'tool_use')) {
      let out;
      try {
        out = await ejecutar(db, b.name, b.input, ctx);
        if (out && out.propuesta) propuestas.push(out.propuesta);
      } catch (e) {
        out = { error: e.message };
      }
      resultados.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out).slice(0, 30_000) });
    }
    messages.push({ role: 'user', content: resultados });
  }
  return { texto: 'No pude terminar de revisar eso. ¿Me lo pedís más concreto?', propuestas };
}

// La respuesta va a la cola. Si trae propuestas, la cola guarda sus ids: cuando
// alguien responda "sí" citando ESTE mensaje, se sabe qué aplicar.
async function responder(cfg, ctx, texto, propuestas = []) {
  await db.collection('salida').add({
    de: cfg.bot,
    para: ctx.chatId,
    texto,
    citar: ctx.mensajeId,
    propuestas,
    estado: 'pendiente',
    creado: new Date(),
  });
}

async function confirmar(idCitado, quien) {
  // El agente escribe idWa en la cola al enviar: con eso se encuentra la respuesta citada.
  const salida = await db.collection('salida').where('idWa', '==', idCitado).limit(1).get();
  const ids = salida.empty ? [] : salida.docs[0].get('propuestas') || [];
  if (!ids.length) return 'Ese mensaje no tiene nada pendiente de confirmar.';

  const hechos = [];
  for (const id of ids) {
    const ref = db.collection('propuestas').doc(id);
    const r = await db.runTransaction(async (tx) => {
      const p = (await tx.get(ref)).data();
      if (!p || p.estado !== 'pendiente') return null;
      if (p.vence.toDate() < new Date()) { tx.update(ref, { estado: 'vencida' }); return null; }
      tx.update(db.collection(p.coleccion).doc(p.docId), {
        ...p.campos,
        ultimaEdicion: { por: quien, origen: 'asistente', propuesta: id, fecha: new Date() },
      });
      tx.update(ref, { estado: 'aplicada', confirmo: quien, aplicada: new Date() });
      return p.resumen;
    });
    if (r) hechos.push(r);
  }
  return hechos.length ? `Listo: ${hechos.join('; ')}.` : 'Ya estaba aplicado o venció (15 min). Pedilo de nuevo.';
}
