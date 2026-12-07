#!/usr/bin/env bash
# Instalación en un Ubuntu limpio. Correr como root, desde la raíz del repositorio:
#   bash despliegue/instalar.sh
# No copia credenciales: hay que dejarlas a mano (ver docs/07-seguridad.md).
set -euo pipefail
cd "$(dirname "$0")/.."

# 1. Paquetes: Node, Chrome para Puppeteer y la pantalla virtual.
apt-get update
apt-get install -y curl ca-certificates xvfb fonts-noto-color-emoji
command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash -; apt-get install -y nodejs; }

# 2. Usuarios separados: "wa" tiene las sesiones; "code" trabaja sin llaves.
id wa   >/dev/null 2>&1 || useradd -m -s /bin/bash wa
id code >/dev/null 2>&1 || useradd -m -s /bin/bash code
chmod 750 /home/wa            # code no puede entrar a /home/wa

# 3. Agente.
mkdir -p /home/wa/agente
cp -r agente/. /home/wa/agente/
chown -R wa:wa /home/wa/agente
sudo -u wa bash -c 'cd /home/wa/agente && npm install --omit=dev'
[ -f /home/wa/agente.env ] || { echo "GOOGLE_APPLICATION_CREDENTIALS=/home/wa/credencial.json" > /home/wa/agente.env; chown wa:wa /home/wa/agente.env; chmod 600 /home/wa/agente.env; }

# 4. Trabajador de Claude Code. La llave de la API va en /etc/trabajador-code.env.
command -v claude >/dev/null || npm install -g @anthropic-ai/claude-code
mkdir -p /opt/trabajador-code
cp -r trabajador-code/. /opt/trabajador-code/
(cd /opt/trabajador-code && npm install --omit=dev)
install -m 755 trabajador-code/eco /usr/local/bin/eco
install -o code -g code -m 644 trabajador-code/CLAUDE.md /home/code/CLAUDE.md
[ -f /etc/trabajador-code.env ] || install -m 600 /dev/null /etc/trabajador-code.env

# 5. Servicios.
cp despliegue/systemd/*.service despliegue/systemd/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now wa-agente wa-vigia.timer wa-noche.timer trabajador-code

echo "Listo. Escaneá los QR con: journalctl -u wa-agente -f  (o tail -f /home/wa/agente.log)"
