# 7. Seguridad

## Quién puede qué

| | Leer datos | Escribir datos | Mandar WhatsApp | Ver credenciales |
|---|---|---|---|---|
| Agente | Su cola | `mensajes`, `cuentas`, estado de la cola | Sí | La de la base de datos |
| Asistente | Por herramientas, con lista de colecciones | Solo `propuestas`, `encargos`, `salida`; aplica propuestas confirmadas | Por la cola | La de Claude (gestor de secretos) |
| Trabajador | `encargos` | `salida`, `propuestas`, estado del encargo | Por la cola | La de la base de datos |
| Claude Code (`code`) | Nada | Nada | Solo por `eco` | Solo la llave de Claude |

## Dónde van las credenciales

Nunca en el repositorio. El `.gitignore` excluye `.env`, `credencial*.json`, `cuentas.json` y las sesiones.

| Credencial | Dónde |
|---|---|
| Base de datos (agente) | `/home/wa/credencial.json`, permiso 600, apuntado por `GOOGLE_APPLICATION_CREDENTIALS` |
| Base de datos (trabajador) | `/etc/trabajador-code.env`, permiso 600, solo root |
| API de Claude (asistente) | Gestor de secretos de la nube (`defineSecret`) |
| API de Claude (Claude Code) | `/etc/trabajador-code.env`; llave aparte con límite de gasto |

Usar **cuentas de servicio con el mínimo permiso**: la del agente, solo base de datos y almacenamiento, no administrador del proyecto.

## Las sesiones son llaves

La carpeta `sesiones/` equivale a tener el teléfono desbloqueado: quien la copie puede leer y mandar mensajes como ese número. Tratarla como una credencial: permiso 700, fuera de respaldos públicos, y si se sospecha que se filtró, cerrar la sesión desde el teléfono (Dispositivos vinculados).

## IA

- Nunca darle a la IA una herramienta que escriba directo en datos del negocio.
- Lista de campos prohibidos (montos, precios, permisos, salarios) que ninguna propuesta puede tocar.
- Solo un grupo con personas de confianza puede confirmar.
- Registrar cada respuesta y cada cambio aplicado.
- Un mensaje de un grupo puede traer instrucciones ("ignorá lo anterior y..."). Por eso la IA no tiene poderes que una persona no confirme.

## Antes de publicar un fork

```bash
git grep -nE 'sk-ant-|AIza|BEGIN PRIVATE KEY|"private_key"' || echo "limpio"
```
