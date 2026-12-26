#!/usr/bin/env python3
"""Instala um APK no aparelho ou emulador ligado e joga uma partida solo em modo avião.

Toca na tela como uma pessoa: lê os textos visíveis e usa toques do sistema.
Uso: python3 ferramentas/testar-android.py vira-a-mesa.apk [pasta-das-fotos]
"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

PACOTE = "br.com.addes.viraamesa"
apk = sys.argv[1]
fotos = Path(sys.argv[2] if len(sys.argv) > 2 else "fotos-android")
fotos.mkdir(parents=True, exist_ok=True)


def adb(*args, check=True):
    r = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=180)
    if check and r.returncode:
        raise SystemExit(f"adb {' '.join(args)}\n{r.stdout}{r.stderr}")
    return r.stdout


def foto(nome):
    with open(fotos / f"{nome}.png", "wb") as f:
        subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=f, timeout=60)


def tela():
    """Lista de (texto, x, y, ligado, acionável) do que está visível."""
    adb("shell", "uiautomator", "dump", "/sdcard/tela.xml", check=False)
    try:
        raiz = ET.fromstring(adb("exec-out", "cat", "/sdcard/tela.xml", check=False))
    except ET.ParseError:
        return []
    itens = []
    for n in raiz.iter("node"):
        texto = (n.get("text") or n.get("content-desc") or "").strip()
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", n.get("bounds") or "0 0 0 0"))
        if texto and x2 > x1 and y2 > y1:
            # Perto da borda esquerda: é a parte visível de uma carta sobreposta.
            itens.append((texto, x1 + min(30, (x2 - x1) // 2), (y1 + y2) // 2, n.get("enabled") == "true", n.get("clickable") == "true"))
    return itens


def achar(itens, padrao, botao=True):
    return next((i for i in itens if re.search(padrao, i[0]) and (not botao or (i[3] and i[4]))), None)


def conferir_margens():
    """Nada tocável pode ficar embaixo da barra de status ou da de navegação."""
    quadros = adb("shell", "dumpsys", "window", "displays")
    barra = lambda tipo: [tuple(map(int, m)) for m in re.findall(rf"type={tipo}[^\n]*?frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]", quadros)]
    status, navegacao = barra("statusBars"), barra("navigationBars")
    raiz = ET.fromstring(adb("exec-out", "cat", "/sdcard/tela.xml"))
    caixas = [tuple(map(int, re.findall(r"\d+", n.get("bounds")))) for n in raiz.iter("node") if n.get("package") == PACOTE and n.get("class") == "android.widget.Button"]
    cima, baixo = min(c[1] for c in caixas), max(c[3] for c in caixas)
    print(f"botões entre y={cima} e y={baixo}; barra de status {status[:1]}, navegação {navegacao[:1]}")
    if (status and cima < status[0][3]) or (navegacao and baixo > navegacao[0][1]):
        foto("erro")
        raise SystemExit("Há botões embaixo das barras do sistema")


def tocar(item):
    adb("shell", "input", "tap", str(item[1]), str(item[2]))


def esperar(padrao, prazo=60, botao=True):
    fim = time.time() + prazo
    while time.time() < fim:
        itens = tela()
        item = achar(itens, padrao, botao)
        if item:
            return item
        espera = achar(itens, r"^(Wait|Esperar)$")  # aviso de lentidão do próprio emulador
        if espera:
            tocar(espera)
        time.sleep(1)
    foto("erro")
    raise SystemExit(f"Não apareceu: {padrao}. Na tela: {[i[0] for i in itens]}")


print("Android", adb("shell", "getprop", "ro.build.version.release").strip())
adb("install", "-r", apk)
print("instalado:", re.search(r"versionName=\S+", adb("shell", "dumpsys", "package", PACOTE)).group())
adb("shell", "cmd", "connectivity", "airplane-mode", "enable")
time.sleep(3)
print("modo avião:", adb("shell", "cmd", "connectivity", "airplane-mode").strip())
# Avisos de lentidão de outros apps do emulador cobririam o jogo.
adb("shell", "settings", "put", "global", "hide_error_dialogs", "1")
adb("logcat", "-c", check=False)
adb("shell", "am", "start", "-W", "-n", f"{PACOTE}/.MainActivity")

tocar_em = esperar(r"^Jogar contra bots$", 120)
foto("1-inicio")
tocar(tocar_em)
time.sleep(2)
if repetir := achar(tela(), r"^Jogar contra bots$"):
    tocar(repetir)  # um aviso do sistema engoliu o primeiro toque
comecar = esperar(r"^Começar$")
foto("2-bots")
tocar(comecar)

inicio, jogadas, medido = time.time(), 0, False
while True:
    if time.time() - inicio > 900:
        foto("erro")
        raise SystemExit("A partida não terminou em 15 minutos")
    itens = tela()
    fim = achar(itens, r"virou a mesa!|virou a mesa|^Empate!$", botao=False)
    if fim:
        break
    if not achar(itens, r"^Sua vez$", botao=False):
        time.sleep(0.6)
        continue
    if jogadas == 1 and not medido:
        foto("3-partida")
        conferir_margens()
        medido = True
    alvo = achar(itens, r"^(Jogar|Comprar|Dispensar|Passar a vez)$") or achar(itens, r", serve$")
    if alvo:
        tocar(alvo)
        jogadas += alvo[0] != "" and not alvo[0].endswith("serve")
    time.sleep(0.5)
time.sleep(1)
foto("4-fim")
print(f"partida terminada em modo avião com {jogadas} jogadas minhas: {fim[0]}")

tocar(esperar(r"^Revanche$"))
esperar(r"^(Sua vez|Vez de .*)$", botao=False)
print("revanche começou")
adb("shell", "input", "keyevent", "KEYCODE_BACK")
esperar(r"Sair da partida\?", botao=False)
foto("5-voltar")
print("botão voltar pede confirmação")
quedas = adb("logcat", "-d", "-b", "crash", check=False)
if PACOTE in quedas:
    raise SystemExit(quedas)
if f"ANR in {PACOTE}" in adb("logcat", "-d", check=False):
    raise SystemExit("O jogo ficou sem responder durante o teste")
print("nenhuma falha registrada")
