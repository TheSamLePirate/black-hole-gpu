#!/bin/bash
# Installs, on a fresh GCP G2 + NVIDIA L4 vWS VM (Ubuntu 22.04), what the game needs to be played from afar:
# the GRID graphics driver (Vulkan → WebGPU), a headless Xorg on the L4 (:0, 1920×1080), PulseAudio,
# Chrome, and Sunshine (NVENC) serving a « Kerr » app to Moonlight. Run as root by scripts/cloud-gpu.ts.
# Idempotent: each step checks whether it is already done. Usage: remote-setup.sh <sunshine-user> <sunshine-pass-file>
set -euo pipefail
WEB_USER="$1"; PASS_FILE="$2"
GRID_URL="https://storage.googleapis.com/nvidia-drivers-us-public/GRID/vGPU19.8/NVIDIA-Linux-x86_64-580.196.11-grid.run"
SUNSHINE_DEB="https://github.com/LizardByte/Sunshine/releases/download/v2026.914.233613/sunshine_2026.914.233613-1+ubuntu22.04_amd64.deb"
PLAYER=player
URL="${KERR_URL:-https://samlepirate.org/}"
export DEBIAN_FRONTEND=noninteractive
log() { echo "[setup] $*"; }

log "1/7 packages"
apt-get update -qq >/dev/null
apt-get install -y -qq build-essential gcc-12 "linux-headers-$(uname -r)" pkg-config libglvnd-dev \
  xserver-xorg-core xserver-xorg-input-libinput x11-xserver-utils xinit openbox \
  pulseaudio libvulkan1 vulkan-tools curl ca-certificates >/dev/null

log "2/7 GRID driver"
if ! nvidia-smi -L 2>/dev/null | grep -q L4; then
  echo "options nvidia NVreg_EnableGpuFirmware=0" > /etc/modprobe.d/nvidia.conf
  curl -sSL -o /tmp/grid.run "$GRID_URL"
  CC=gcc-12 sh /tmp/grid.run --silent || { grep -E "ERROR" /var/log/nvidia-installer.log | head -5; exit 1; }
fi
nvidia-smi --query-gpu=name,driver_version --format=csv,noheader

log "3/7 Xorg on the L4 (virtual 1920x1080, no monitor)"
BUSID=$(nvidia-xconfig --query-gpu-info | awk '/PCI BusID/{print $4; exit}')
rm -f /etc/X11/xorg.conf # nvidia-xconfig merges into an existing file: start from a clean one
nvidia-xconfig -o /etc/X11/xorg.conf --busid="$BUSID" --allow-empty-initial-configuration \
  --virtual=1920x1080 --depth=24 --metamodes="1920x1080_60 +0+0" >/dev/null
# Without MetaModes the virtual head starts at 1024x768 inside the 1920x1080 screen (Sunshine then streams 1024x768).
# The vWS L4 has a virtual display head: no ConnectedMonitor/EDID needed (UseDisplayDevice None is refused with Virtual).
cat > /etc/systemd/system/kerr-xorg.service <<EOF
[Unit]
Description=Headless Xorg on the NVIDIA L4 (:0)
After=systemd-user-sessions.service
[Service]
ExecStart=/usr/bin/Xorg :0 -config /etc/X11/xorg.conf -nolisten tcp -noreset vt7
Restart=always
[Install]
WantedBy=multi-user.target
EOF

log "4/7 player user, uinput, Chrome"
id "$PLAYER" >/dev/null 2>&1 || useradd -m -s /bin/bash -G input,video,audio "$PLAYER"
modprobe uinput; echo uinput > /etc/modules-load.d/uinput.conf
echo 'KERNEL=="uinput", SUBSYSTEM=="misc", GROUP="input", MODE="0660", OPTIONS+="static_node=uinput"' \
  > /etc/udev/rules.d/60-sunshine-uinput.rules
udevadm control --reload-rules && udevadm trigger
if ! command -v google-chrome >/dev/null; then
  curl -sSL -o /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
  apt-get install -y -qq /tmp/chrome.deb >/dev/null
fi
google-chrome --version

log "5/7 Sunshine"
if ! command -v sunshine >/dev/null; then
  curl -sSL -o /tmp/sunshine.deb "$SUNSHINE_DEB"
  apt-get install -y -qq /tmp/sunshine.deb >/dev/null
fi
H=/home/$PLAYER; CFG=$H/.config/sunshine; mkdir -p "$CFG"
cat > "$CFG/sunshine.conf" <<EOF
sunshine_name = kerr-cloud
capture = x11
encoder = nvenc
system_tray = disabled
origin_web_ui_allowed = pc
min_log_level = info
EOF
# The game: Chrome in kiosk on the L4 (Vulkan → WebGPU), a profile kept on disk so the shader cache survives.
cat > "$H/kerr-chrome.sh" <<EOF
#!/bin/bash
exec google-chrome --kiosk --start-fullscreen --no-first-run --no-default-browser-check \\
  --user-data-dir=$H/.kerr-chrome --enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan \\
  --disable-gpu-sandbox --ignore-gpu-blocklist --autoplay-policy=no-user-gesture-required "\${1:-$URL}"
EOF
chmod +x "$H/kerr-chrome.sh"
cat > "$CFG/apps.json" <<EOF
{ "env": { "PATH": "\$(PATH):\$(HOME)/.local/bin" },
  "apps": [
    { "name": "Kerr", "cmd": "$H/kerr-chrome.sh", "auto-detach": "false", "wait-all": "true" },
    { "name": "Desktop", "image-path": "desktop.png" }
  ] }
EOF
chown -R "$PLAYER:$PLAYER" "$H"
sudo -u "$PLAYER" sunshine --creds "$WEB_USER" "$(cat "$PASS_FILE")" >/dev/null 2>&1 || true
rm -f "$PASS_FILE"

log "6/7 session services (openbox + pulseaudio + sunshine on :0)"
cat > /etc/systemd/system/kerr-session.service <<EOF
[Unit]
Description=Player session on :0 (openbox, pulseaudio, sunshine)
After=kerr-xorg.service
Requires=kerr-xorg.service
[Service]
User=$PLAYER
Environment=DISPLAY=:0
Environment=XDG_RUNTIME_DIR=/run/user/$(id -u $PLAYER)
ExecStartPre=/bin/sleep 2
ExecStart=/bin/bash -lc 'mkdir -p \$XDG_RUNTIME_DIR; pulseaudio --start --exit-idle-time=-1; openbox & exec sunshine'
Restart=always
[Install]
WantedBy=multi-user.target
EOF
loginctl enable-linger "$PLAYER" || true
mkdir -p "/run/user/$(id -u $PLAYER)"; chown "$PLAYER:$PLAYER" "/run/user/$(id -u $PLAYER)"
systemctl daemon-reload
systemctl enable kerr-xorg.service kerr-session.service >/dev/null 2>&1
systemctl reset-failed kerr-xorg.service kerr-session.service 2>/dev/null || true
systemctl restart kerr-xorg.service || { grep -E "\(EE\)" /var/log/Xorg.0.log | head -8; exit 1; }
systemctl restart kerr-session.service
sleep 8

log "7/7 checks"
DISPLAY=:0 sudo -u "$PLAYER" vulkaninfo --summary 2>&1 | grep -m2 -E "deviceName" || true
systemctl is-active kerr-xorg.service kerr-session.service
ss -ltnp | grep -E ':(47984|47989|47990|48010)\b' | awk '{print "listening", $4}' || true
log "SETUP_OK"
