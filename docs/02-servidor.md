# 2. El servidor

## Tamaño

Cada número es un Chrome con WhatsApp Web abierto. En la práctica:

| Números | Memoria recomendada | Núcleos |
|---|---|---|
| 1 a 3 | 4 GB | 2 |
| 4 a 8 | 12 GB | 6 a 8 |

El pico es al arrancar, cuando todas las sesiones sincronizan a la vez. Por eso el agente las abre de a una, con 20 segundos entre cada una. Con 8 números en 8 GB hubo reinicios por falta de memoria; en 12 GB quedó estable.

Cualquier proveedor de VPS sirve. Conviene uno con consola web, para entrar si el SSH falla.

## Sistema

- Ubuntu LTS, hora local configurada (`timedatectl set-timezone America/Costa_Rica`), para que los timers y las bitácoras coincidan con el horario del equipo.
- SSH solo con llave, contraseña desactivada, firewall con solo el puerto 22 abierto. El agente no necesita puertos de entrada: todo sale hacia afuera.
- Actualizaciones de seguridad automáticas (`unattended-upgrades`).

## Usuarios

| Usuario | Tiene | No puede |
|---|---|---|
| `wa` | Sesiones de WhatsApp, credencial de la base de datos | |
| `code` | Su carpeta de encargos y recursos de marca | Leer `/home/wa` (permiso 750) |
| `root` | Corre el trabajador, que lanza Claude Code como `code` | |

## Chrome sin pantalla

WhatsApp Web se comporta mejor con un navegador "con pantalla". En un servidor no hay pantalla, así que el agente corre dentro de **Xvfb**, una pantalla virtual:

```
xvfb-run -a --server-args="-screen 0 1280x900x24" node agente.js
```

Puppeteer descarga su propio Chrome al instalar `whatsapp-web.js`. Hace falta `fonts-noto-color-emoji` para que los emojis no salgan como cuadros en las capturas.

## systemd

Todo corre como servicios, nada con `screen` ni `pm2`:

| Unidad | Para qué |
|---|---|
| `wa-agente.service` | El agente. `Restart=always` y `MemoryMax` como red de seguridad. |
| `wa-vigia.timer` | Cada 5 min: si `latido.txt` no cambió en 10 min, reinicia el agente. Cubre el proceso vivo pero colgado. |
| `wa-noche.timer` | 3:30 a. m.: reinicio diario. Chrome acumula memoria con los días. |
| `trabajador-code.service` | Los encargos de Claude Code. |

Los archivos están en [`despliegue/systemd`](../despliegue/systemd) y [`despliegue/instalar.sh`](../despliegue/instalar.sh) los instala.

## Publicar cambios

El repositorio es la fuente. Nunca editar a mano en el servidor:

```bash
rsync -a --exclude node_modules ./ root@SERVIDOR:/root/src/
ssh root@SERVIDOR 'bash /root/src/despliegue/instalar.sh'
```

Reiniciar el agente deja los números uno o dos minutos sin servicio. Evitar hacerlo a la hora de los reportes programados.
