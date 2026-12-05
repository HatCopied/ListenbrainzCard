FROM node:20-slim

# Bibliotecas que o Chromium (Puppeteer) precisa pra abrir no Linux
RUN apt-get update && apt-get install -y \
    ca-certificates \
    fonts-liberation \
    fonts-roboto \
    fontconfig \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcairo2 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libexpat1 \
    libfontconfig1 \
    libgbm1 \
    libglib2.0-0 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libx11-6 \
    libx11-xcb1 \
    libxcb1 \
    libxcomposite1 \
    libxcursor1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrandr2 \
    libxrender1 \
    libxss1 \
    libxtst6 \
    wget \
    xdg-utils \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Inter instalada no sistema: é ela que o Chromium usa pra desenhar o card baixado (PNG).
# 5 cortes estáticos, um por peso; o nome de família "Inter" já vem dentro de cada .ttf, não precisa de fonts.conf.
COPY fonts/ /usr/local/share/fonts/inter/
RUN fc-cache -f -v

WORKDIR /app

# .puppeteerrc.cjs antes do npm ci: o Puppeteer lê ele ao baixar o Chromium
COPY package*.json .puppeteerrc.cjs ./
RUN npm ci

COPY server.js lfm-launch.js LastfmCard.html mapa.html fonts.css ./
COPY fonts/ ./fonts/
COPY public/ ./public/

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "server.js"]
