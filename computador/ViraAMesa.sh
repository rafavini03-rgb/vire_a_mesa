#!/bin/sh
# Abre o jogo no Linux, cuidando do que muda de um sistema para outro.
pasta="$(dirname "$(readlink -f "$0")")"
programa="$pasta/viraamesa-programa"

# Em sistemas enxutos podem faltar bibliotecas: só nesse caso usa as que vêm junto.
if ldd "$programa" 2>/dev/null | grep -q 'not found'; then
  export LD_LIBRARY_PATH="$pasta/reserva${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi

# O isolamento do Chromium não funciona como root (o caso do Puppy) nem onde o
# sistema proíbe criar espaços de usuário. O jogo só abre os próprios arquivos.
if [ "$(id -u)" = 0 ] || ! unshare -Ur true 2>/dev/null; then
  set -- --no-sandbox "$@"
fi
exec "$programa" "$@"
