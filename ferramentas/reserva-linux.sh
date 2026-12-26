#!/bin/sh
# Roda dentro de um debian:12 limpo, com o jogo em /jogo. Copia para /jogo/reserva as
# bibliotecas que o programa usa e que um sistema só com o Addes Launcher não teria.
set -eu
export DEBIAN_FRONTEND=noninteractive
instalar() { apt-get install -yq --no-install-recommends "$@" >/dev/null; }
apt-get update -q >/dev/null
instalar libgtk-3-0 libgl1 libegl1 libgl1-mesa-dri
ldconfig -p | awk '{print $1}' | sort -u > /antes
instalar libnss3 libasound2 libgbm1 libcups2 libatk-bridge2.0-0 libatspi2.0-0 libxkbcommon0 libdrm2 libxcomposite1 libxdamage1 libxrandr2 libxss1 libxtst6 libdbus-1-3 libexpat1
mkdir -p /jogo/reserva
ldd /jogo/viraamesa-programa > /ligadas
if grep 'not found' /ligadas; then echo "Falta pacote na lista"; exit 1; fi
# Copia, de uma lista do ldd, o que o sistema enxuto não teria.
copiar() {
  awk '$3 ~ /^\// {print $1, $3}' | sort -u | while read -r nome caminho; do
    case "$caminho" in /jogo/*) continue ;; esac
    grep -qxF "$nome" /antes || [ -e "/jogo/reserva/$nome" ] || cp -L "$caminho" /jogo/reserva/
  done
}
copiar < /ligadas
# O NSS carrega estes módulos por conta própria, então o ldd não os mostra.
if [ -e /jogo/reserva/libnss3.so ]; then
  for f in $(dpkg -L libnss3 | grep -E '\.(so|chk)$'); do cp -L "$f" /jogo/reserva/; done
  [ -e /jogo/reserva/libsoftokn3.so ] || { echo "Falta o libsoftokn3 do NSS"; exit 1; }
fi
# E o que as próprias bibliotecas de reserva usam, como o SQLite do NSS.
ldd /jogo/reserva/*.so* | copiar
chmod 644 /jogo/reserva/*
chown -R --reference=/jogo /jogo/reserva
ls /jogo/reserva
