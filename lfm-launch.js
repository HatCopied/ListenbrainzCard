// Abre o navegador do Last.fm: prefere o Google Chrome instalado (passa melhor nos testes do site)
// e usa o Chromium do Puppeteer só se o Chrome não existir. O perfil fica na pasta lfm-profile,
// então o login feito uma vez (login-lastfm.js) continua valendo nas próximas vezes.
const path = require('path');
const puppeteer = require('puppeteer');
const PROFILE_DIR = process.env.LFM_PROFILE || path.join(__dirname, 'lfm-profile');

async function lfmLaunch(headless, extraArgs) {
  const base = {
    headless, userDataDir: PROFILE_DIR, protocolTimeout: 60000, defaultViewport: headless ? undefined : null,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'].concat(extraArgs || [])
  };
  try { return await puppeteer.launch(Object.assign({ channel: 'chrome' }, base)); }
  catch (e) { return puppeteer.launch(base); }   // sem Chrome instalado: Chromium do Puppeteer
}
module.exports = { lfmLaunch, PROFILE_DIR };
