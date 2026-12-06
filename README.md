# Hatcharts

Card mensal, vídeo e mapa musical a partir do seu histórico do ListenBrainz.

## Como rodar

1. Instale o [Node.js](https://nodejs.org/) (versão 18 ou mais nova, LTS).
2. Na pasta do projeto, rode `npm install` (o Puppeteer baixa o Chromium, pode demorar; se um download antigo ficou pela metade, o projeto apaga e baixa de novo sozinho).
3. Rode `npm start` e abra http://localhost:3000.

![Card](assets/screenshot2.png)
![Card](assets/screenshot3.png)

## Saves

Na tela de saves, clique em "+ Novo save", escreva seu nome de usuário do ListenBrainz e dê Enter. Não precisa de token nem de chave: as escutas públicas vêm direto da API. Os dados ficam só no navegador. O botão ↻ do save atualiza só os meses que faltam.

Os minutos saem na hora: o app usa a duração que o ListenBrainz já manda em cada escuta e, nas faixas sem duração, a média das que têm (estimativa, sem esperar o MusicBrainz). O save guarda só o nome de usuário: ao clicar nele, as escutas dos últimos 13 meses são puxadas do ListenBrainz na hora. Elas ficam no navegador por 1 hora, só pra um recarregar sem querer não perder nada.

O Deezer (capa, álbum e trecho de áudio) agora tenta de novo sozinho quando recusa ou demora, e as 3 músicas mais ouvidas de cada mês são buscadas de fundo logo que o save abre; trocar por outra música ainda pode levar um instante.

## Card e Vídeo

A troca Card / Vídeo / Animado fica na zona de controle, ao lado do card.

- **Card**: abas Templates, Fotos, Galeria e Cores (o seletor de artista fica na Galeria; "Posicionar foto e degradê" fica em Fotos).
- **Vídeo**: abas Música, Templates e Cores. Em Templates você escolhe o desenho do vídeo (Disco, iPhone, Discord, Tela cheia, Notificação, Adesivo, Polaroid), cada miniatura já mostra a sua música; a escolha fica salva no navegador. Nos modelos novos a barra e os tempos andam junto com o trecho. A lista tem as mais ouvidas do mês escolhido e, embaixo, as de todos os tempos; a lupa busca qualquer música. A duração é 30 s (o botão alterna com 15 s) e o botão ▸ escolhe onde o trecho começa. O Deezer só entrega 30 s de cada música; pra escolher o começo na música inteira, carregue o arquivo dela. O desenho e a gravação acontecem no navegador (`public/vendor/hc-share.js`); deixe a aba aberta e visível enquanto grava.
- **Animado**: o card do mês em vídeo (`public/vendor/hc-anim.js`). A abertura tem sempre os 3 artistas mais ouvidos, cada um por 4 s (o botão de segundos ao lado do vídeo anda 4 → 5 → 6 → 4), e depois o card parado mexendo de leve. Os botões ao lado do vídeo são Prévia, Gravar, Som (tudo) e Intro (liga/desliga só o som da abertura, o card continua com som). Na aba Música aparecem em cima as músicas escolhidas: 1º artista (amarelo), 2º (prata), 3º (bronze) e a do card (branco). Clique numa delas (ou no número em cima do vídeo) e troque pela lista ou pela lupa; por padrão cada artista usa a música mais tocada dele. A aba Tempo tem o card parado e onde a música do card começa.

## Mapa musical

Abra http://localhost:3000/mapa. Cada país mostra a foto do artista que você mais ouviu (automática, trocável, salva no navegador). O país de cada artista vem do MusicBrainz (1 consulta por segundo, só na primeira vez; depois fica em `cache/artist-countries.json`). Se quiser, defina `MB_CONTACT` com seu e-mail antes do `npm start`, como o MusicBrainz pede.

## Arquivos

- `LastfmCard.html`: card e vídeo
- `mapa.html`: mapa
- `server.js`: servidor (fotos, Deezer, MusicBrainz, download do card em PNG)
- `public/vendor/`: bibliotecas do mapa, `hc-import.js` (saves), `hc-share.js` (vídeo) e `hc-anim.js` (animado)
- `lfm-launch.js`: abre o navegador que o servidor usa pra ler páginas do Last.fm

## Hospedar no Render (celular)

1. Suba esta pasta num repositório do GitHub (o `.gitignore` já deixa de fora `node_modules`, `cache` e zips).
2. No Render: **New → Web Service**, escolha o repositório. Ele lê o `render.yaml` e usa o `Dockerfile` (runtime Docker). Não precisa de chave de API.
3. Abra o endereço `https://….onrender.com` no celular. A versão celular liga sozinha; o mapa fica em `/mapa`.

O `Dockerfile` instala as bibliotecas do Chromium e a fonte **Inter** (`fonts/`) no sistema: é isso que faz o card baixado sair com a mesma letra da tela. Se trocar ou apagar a pasta `fonts/`, o PNG do card muda de fonte.

Os saves (só o nome de usuário) ficam no navegador do aparelho; as escutas são lidas direto do ListenBrainz pelo navegador e ficam lá por 1 hora.

## Versão celular

Liga sozinha em celular. No computador: botão **Versão celular** na tela de saves, ou `?m=1` / `?m=0` no endereço. Arquivos: `public/vendor/hc-mobile.css` e `hc-mobile.js`.
