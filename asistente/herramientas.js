// Herramientas que la IA puede usar. Regla de diseño:
//   - Las de consulta solo LEEN.
//   - Las que cambian algo solo PROPONEN: dejan un documento pendiente que una
//     persona autorizada confirma con "sí". La IA nunca escribe datos del negocio.
//
// Los nombres de colecciones (citas, inventario...) son de ejemplo; cada negocio
// pone las suyas. Lo importante es que cada herramienta copie el mismo criterio
// que ya usa el reporte o la pantalla equivalente, para que el bot y el sistema
// den siempre el mismo número.

const MAX_FILAS = 200;

const DEFINICIONES = [
  {
    name: 'citas_del_dia',
    description: 'Lista las citas de una fecha (AAAA-MM-DD) con estado, técnico y monto.',
    input_schema: { type: 'object', properties: { fecha: { type: 'string' } }, required: ['fecha'] },
  },
  {
    name: 'consultar',
    description: 'Consulta genérica de solo lectura sobre una colección permitida, con filtros de igualdad.',
    input_schema: {
      type: 'object',
      properties: {
        coleccion: { type: 'string', enum: ['citas', 'clientes', 'inventario', 'empleados'] },
        filtros: { type: 'object', description: 'campo: valor' },
        limite: { type: 'number' },
      },
      required: ['coleccion'],
    },
  },
  {
    name: 'proponer_cambio',
    description: 'Propone modificar campos de un documento. NO lo aplica: queda pendiente hasta que Gerencia responda "sí".',
    input_schema: {
      type: 'object',
      properties: {
        coleccion: { type: 'string', enum: ['citas', 'tareas'] },
        id: { type: 'string' },
        campos: { type: 'object' },
        resumen: { type: 'string', description: 'Qué cambia, en una frase para la persona que confirma.' },
      },
      required: ['coleccion', 'id', 'campos', 'resumen'],
    },
  },
  {
    name: 'encargar_a_code',
    description: 'Encarga a Claude Code un trabajo que necesita archivos o varios pasos (diseñar un afiche, armar un reporte, revisar datos a fondo). Entrega en el mismo chat.',
    input_schema: {
      type: 'object',
      properties: { pedido: { type: 'string', description: 'Pedido completo, con todo el contexto necesario.' } },
      required: ['pedido'],
    },
  },
  {
    name: 'aprender_regla',
    description: 'Guarda una regla o corrección que Gerencia enseñó ("aprendé que..."). Entra en el contexto de las próximas respuestas.',
    input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
  },
];

// Campos que la IA nunca puede proponer cambiar, aunque se lo pidan.
const CAMPOS_PROHIBIDOS = new Set(['monto', 'precio', 'permisos', 'salario', 'historial', 'uid']);

async function ejecutar(db, nombre, inp, ctx) {
  switch (nombre) {
    case 'citas_del_dia': {
      const snap = await db.collection('citas').where('fecha', '==', inp.fecha).limit(MAX_FILAS).get();
      return snap.docs.map((d) => ({ id: d.id, ...elegir(d.data(), ['hora', 'cliente', 'estado', 'tecnico', 'monto']) }));
    }

    case 'consultar': {
      let q = db.collection(inp.coleccion);
      for (const [campo, valor] of Object.entries(inp.filtros || {})) q = q.where(campo, '==', valor);
      const snap = await q.limit(Math.min(inp.limite || 50, MAX_FILAS)).get();
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    case 'proponer_cambio': {
      const malos = Object.keys(inp.campos).filter((c) => CAMPOS_PROHIBIDOS.has(c));
      if (malos.length) return { error: `No se pueden proponer cambios a: ${malos.join(', ')}` };
      const existe = await db.collection(inp.coleccion).doc(inp.id).get();
      if (!existe.exists) return { error: 'El documento no existe.' };
      const ref = await db.collection('propuestas').add({
        tipo: 'cambio',
        coleccion: inp.coleccion,
        docId: inp.id,
        antes: elegir(existe.data(), Object.keys(inp.campos)),
        campos: inp.campos,
        resumen: inp.resumen,
        chatId: ctx.chatId,
        pidio: ctx.autor,
        estado: 'pendiente',
        vence: new Date(Date.now() + 15 * 60_000),
        creado: new Date(),
      });
      return { propuesta: ref.id, aviso: 'Pendiente de confirmación. Pedile a Gerencia que responda "sí" citando este mensaje.' };
    }

    case 'encargar_a_code': {
      const ref = await db.collection('encargos').add({
        pedido: inp.pedido,
        chatId: ctx.chatId,
        citar: ctx.mensajeId,
        pidio: ctx.autor,
        estado: 'pendiente',
        creado: new Date(),
      });
      return { encargo: ref.id, aviso: 'Encargado. Claude Code entrega en este chat.' };
    }

    case 'aprender_regla': {
      if (!ctx.esGerencia) return { error: 'Solo Gerencia puede enseñar reglas.' };
      await db.collection('config').doc('asistente').set(
        { reglas: require('firebase-admin').firestore.FieldValue.arrayUnion({ texto: inp.texto, por: ctx.autor, fecha: new Date().toISOString() }) },
        { merge: true },
      );
      return { ok: true };
    }

    default:
      return { error: `Herramienta desconocida: ${nombre}` };
  }
}

function elegir(obj, campos) {
  const r = {};
  for (const c of campos) if (obj[c] !== undefined) r[c] = obj[c];
  return r;
}

module.exports = { DEFINICIONES, ejecutar };
