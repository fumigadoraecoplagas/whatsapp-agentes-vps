// Acceso a la base de datos. Todo lo que el agente lee o escribe pasa por aquí,
// así cambiar Firestore por Postgres, Redis o Supabase toca un solo archivo.
//
// Colecciones (nombres de ejemplo):
//   mensajes/{id}        lo que entra y sale por cada número
//   salida/{id}          cola de mensajes por mandar
//   cuentas/{numero}     estado de cada sesión (conectado, último latido)

const admin = require('firebase-admin');

// La credencial NO va en el código: GOOGLE_APPLICATION_CREDENTIALS apunta a un
// archivo de cuenta de servicio con permisos solo de base de datos y storage.
admin.initializeApp();
const db = admin.firestore();
const ahora = () => admin.firestore.FieldValue.serverTimestamp();

async function guardarMensaje(numero, m) {
  // El id de WhatsApp es único: si el mismo mensaje llega dos veces (reconexión),
  // se sobrescribe en lugar de duplicarse.
  await db.collection('mensajes').doc(m.id).set({ numero, ...m, guardado: ahora() }, { merge: true });
}

async function estadoCuenta(numero, datos) {
  await db.collection('cuentas').doc(numero).set({ ...datos, actualizado: ahora() }, { merge: true });
}

// Escucha la cola de salida de un número. Llama a `enviar` con cada documento
// pendiente y marca el resultado. Devuelve la función para dejar de escuchar.
function escucharSalida(numero, enviar) {
  const q = db.collection('salida')
    .where('de', '==', numero)
    .where('estado', '==', 'pendiente');

  return q.onSnapshot(async (snap) => {
    for (const cambio of snap.docChanges()) {
      if (cambio.type !== 'added') continue;
      const ref = cambio.doc.ref;

      // Tomar el documento en una transacción: si dos procesos lo ven a la vez,
      // solo uno lo pasa a "enviando". Evita mensajes duplicados.
      const tomado = await db.runTransaction(async (tx) => {
        const d = await tx.get(ref);
        if (d.get('estado') !== 'pendiente') return null;
        tx.update(ref, { estado: 'enviando', tomado: ahora() });
        return d.data();
      });
      if (!tomado) continue;

      try {
        const idWa = await enviar(tomado);
        await ref.update({ estado: 'enviado', idWa, enviado: ahora() });
      } catch (e) {
        const intentos = (tomado.intentos || 0) + 1;
        // Hasta 3 intentos; después queda en error para que una persona lo vea.
        await ref.update({
          estado: intentos < 3 ? 'pendiente' : 'error',
          intentos,
          error: String(e && e.message || e).slice(0, 500),
        });
      }
    }
  }, (err) => console.error(`[${numero}] cola de salida:`, err.message));
}

module.exports = { guardarMensaje, estadoCuenta, escucharSalida };
