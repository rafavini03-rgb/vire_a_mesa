#!/usr/bin/env bash
# Confere um APK antes de publicar: assinatura, pacote, versão e, se já houver
# uma versão no ar, se a chave é a mesma e o versionCode subiu.
# Uso: conferir-apk.sh ARQUIVO.apk VERSAO LINK_DA_ULTIMA
set -euo pipefail
apk="$1" versao="$2" link="$3"
bt="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
certificado() { "$bt/apksigner" verify --print-certs "$1" | sed -n 's/^.*certificate SHA-256 digest: //p' | head -1; }
campo() { "$bt/aapt2" dump badging "$1" | sed -n "s/^package:.* $2='\([^']*\)'.*/\1/p"; }

"$bt/apksigner" verify --verbose "$apk" | head -6
[ "$(campo "$apk" versionName)" = "$versao" ] || { echo "::error::versionName diferente de $versao"; exit 1; }
[ "$("$bt/aapt2" dump packagename "$apk")" = br.com.addes.viraamesa ] || { echo "::error::Identificador do app mudou"; exit 1; }
cert="$(certificado "$apk")"
[ -n "$cert" ] || { echo "::error::Certificado não encontrado"; exit 1; }
echo "Versão $versao, versionCode $(campo "$apk" versionCode), certificado $cert"

anterior="$(mktemp)"
codigo="$(curl -sSL -o "$anterior" -w '%{http_code}' "$link")"
if [ "$codigo" = 404 ]; then
  echo "Primeira versão publicada: nada com que comparar."
  exit 0
fi
[ "$codigo" = 200 ] || { echo "::error::Não deu para baixar a versão anterior ($codigo)"; exit 1; }
[ "$(certificado "$anterior")" = "$cert" ] || { echo "::error::A chave é diferente da versão no ar: o Android recusaria a atualização"; exit 1; }
[ "$(campo "$apk" versionCode)" -gt "$(campo "$anterior" versionCode)" ] || { echo "::error::O versionCode precisa ser maior que o da versão no ar"; exit 1; }
echo "Atualiza a versão $(campo "$anterior" versionName) com a mesma chave."
