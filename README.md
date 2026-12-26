# Vira a Mesa

Jogo casual de cartas para 2 a 4 pessoas, contra bots ou em salas online. Roda no navegador, no Android, no Windows e no Linux com o mesmo código.

- **Jogar no navegador:** https://rafavini03-rgb.github.io/vire_a_mesa/
- **APK:** https://github.com/rafavini03-rgb/vire_a_mesa/releases/latest/download/vira-a-mesa.apk
- **Windows e Linux:** pelo Addes Launcher ou em [Releases](../../releases/latest)

## Rodar

Precisa do Node 24.

```
npm ci
npm run dev        # jogo em http://localhost:5173
npm test           # regras, bots e servidor
npm run tipos      # verificação de tipos
```

## Multiplayer local

```
npm run build
npm run servidor
```

Abra o endereço que aparece no terminal em dois navegadores ou em dois aparelhos da mesma rede. Um cria a sala, o outro entra com o código. Para desenvolver, deixe `npm run dev` e `npm run servidor` abertos ao mesmo tempo.

## Multiplayer pela internet

1. Hospede o servidor em qualquer serviço que rode Node 24 ou Docker e aceite WebSocket com HTTPS. O `Dockerfile` está pronto e a porta vem de `PORT`. Use **uma instância só**: as salas ficam na memória.
2. No GitHub, em Settings > Secrets and variables > Actions > Variables, crie `SERVIDOR_URL` com o endereço, como `wss://meu-servidor.exemplo.com`.
3. Rode o workflow Verificar para atualizar a web e lance uma versão nova para atualizar o APK.

`ORIGENS`, opcional no servidor, limita quais sites podem se conectar, separados por vírgula. Ao usar, inclua `https://localhost` (app Android) e `app://jogo` (Windows e Linux).

## Gerar o APK no computador

Precisa do JDK 21 e do Android SDK.

```
npm run android
cd android
./gradlew assembleRelease      # no Windows: gradlew assembleRelease
```

Sem as variáveis `ANDROID_CHAVE_ARQUIVO` e `ANDROID_SENHA`, o APK sai sem assinatura e serve só para conferir o build.

## Gerar os pacotes de Windows e Linux

```
npm run computador
```

Precisa de `zip` e `tar`; os arquivos saem em `saida/`. No Linux, abra `ViraAMesa`; no Windows, `ViraAMesa.exe`. F11 alterna a tela cheia.

## Publicar

Uma vez só, antes da primeira versão (cria a chave em `Documents/Chaves/vira-a-mesa`, cadastra os secrets e liga o Pages):

```
npm run preparar
```

Para cada versão nova:

```
npm version minor --no-git-tag-version      # ou patch; só muda o número
git commit -am "Versão nova"
git push
```

Quando a versão do `package.json` ainda não saiu, o envio para `main` gera o APK assinado e os pacotes de Windows e Linux, testa os três, cria a tag `vX.Y.Z` e publica a release. Com a versão repetida, nada é lançado. O workflow recusa o lançamento se a chave mudar ou se a versão não subir, porque o Android não atualizaria o app.

## Onde fica cada coisa

| Pasta | Conteúdo |
| --- | --- |
| `src/motor` | Regras, usadas pelo solo e pelo servidor |
| `src/bots` | As três dificuldades |
| `src/interface` | Telas, cartas e sons |
| `src/rede` | Protocolo e conexão com a sala |
| `servidor` | Salas online |
| `testes` | Regras, bots e servidor |
| `android` | Projeto Android |
| `computador` | Janela para Windows e Linux |
| `ferramentas` | Ícones, pacotes e testes de publicação |
