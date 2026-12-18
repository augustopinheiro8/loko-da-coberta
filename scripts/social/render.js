// Gera o JPEG de um slide num Chrome sem tela, pelo protocolo DevTools (WebSocket nativo do Node, sem pacotes).
// Antes de capturar, confere se imagens e fontes carregaram e se nenhum texto vazou. Na dúvida, reprova.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const WIN = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const caminhoChrome = () => process.env.CHROME || (process.platform === 'win32' ? WIN : 'google-chrome');
function chromeDisponivel() {
  const c = caminhoChrome();
  if (path.isAbsolute(c)) return fs.existsSync(c);
  try { execFileSync('which', [c], { stdio: 'ignore' }); return true; } catch { return false; }
}
const esperar = ms => new Promise(r => setTimeout(r, ms));

// Roda dentro da página. Margens: miolo 3:4 do feed (34px nas laterais); story com 250px livres no topo e 340px embaixo.
const CHECAGEM = `(async () => {
  const fim = Date.now() + 15000;
  // a folha do Google Fonts precisa chegar antes; document.fonts.check dá true quando nem há fonte declarada
  const carregada = f => [...document.fonts].some(x => x.family.replace(/"/g, '') === f && x.status === 'loaded');
  while (Date.now() < fim && (document.readyState !== 'complete' || !carregada('Besley') || !carregada('Public Sans'))) await new Promise(r => setTimeout(r, 100));
  await document.fonts.ready;
  const imgs = [...document.images];
  while (Date.now() < fim && imgs.some(i => !i.complete)) await new Promise(r => setTimeout(r, 100));
  const p = [];
  for (const i of imgs) if (!i.complete || !i.naturalWidth) p.push('imagem não carregou: ' + i.src.slice(0, 120));
  if (!carregada('Besley') || !carregada('Public Sans')) p.push('fonte não carregou');
  const ab = document.querySelector('.ab');
  const W = ab.clientWidth, H = ab.clientHeight, story = ab.classList.contains('story');
  const topo = story ? 250 : 0, base = story ? 340 : 0;
  const txt = ab.querySelector('.txt');
  if (txt.scrollHeight > txt.clientHeight + 1) p.push('texto vazou: altura ' + txt.scrollHeight + '/' + txt.clientHeight);
  for (const el of [txt, ...txt.querySelectorAll('*'), ...ab.querySelectorAll('.marca')]) {
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') p.push('texto vazou: largura em ' + (el.className || el.tagName));
    const r = el.getBoundingClientRect();
    if (r.width && (r.left < 34 || r.right > W - 34 || r.top < topo || r.bottom > H - base)) p.push('texto fora da área segura: ' + (el.className || el.tagName));
  }
  const foto = ab.querySelector('.foto');
  if (foto && foto.offsetParent !== null && txt.getBoundingClientRect().top < foto.getBoundingClientRect().bottom - 1) p.push('texto vazou: em cima da foto');
  return [...new Set(p)];
})()`;

async function abrirChrome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loko-chrome-'));
  const proc = spawn(caminhoChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
  const arquivo = path.join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(arquivo); i++) await esperar(100);
  if (!fs.existsSync(arquivo)) { proc.kill(); throw new Error('Chrome não abriu a porta de depuração'); }
  await esperar(100); // o arquivo pode ainda estar sendo escrito
  const [porta, caminho] = fs.readFileSync(arquivo, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${porta}${caminho}`);
  await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error('falha ao conectar no Chrome')); });

  let id = 0;
  const pendentes = new Map();
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    const p = pendentes.get(msg.id);
    if (!p) return;
    pendentes.delete(msg.id);
    if (msg.error) p.erro(new Error(msg.error.message)); else p.ok(msg.result);
  };
  const enviar = (method, params = {}, sessionId) => new Promise((ok, erro) => {
    const n = ++id;
    pendentes.set(n, { ok, erro });
    ws.send(JSON.stringify({ id: n, method, params, sessionId }));
  });

  async function capturar(html, { largura, altura }) {
    const { targetId } = await enviar('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await enviar('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => enviar(m, p, sessionId);
    try {
      await s('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
      const { frameTree } = await s('Page.getFrameTree');
      await s('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
      const r = await s('Runtime.evaluate', { expression: CHECAGEM, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) return { ok: false, problemas: ['erro na checagem: ' + r.exceptionDetails.text] };
      const problemas = r.result.value;
      if (problemas.length) return { ok: false, problemas };
      const { data } = await s('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: 0, y: 0, width: largura, height: altura, scale: 1 } });
      return { ok: true, jpeg: Buffer.from(data, 'base64') };
    } finally {
      await enviar('Target.closeTarget', { targetId }).catch(() => {});
    }
  }

  async function fechar() {
    await enviar('Browser.close').catch(() => {});
    ws.close();
    for (let i = 0; i < 30 && proc.exitCode === null; i++) await esperar(100);
    if (proc.exitCode === null) proc.kill();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  return { capturar, fechar };
}

module.exports = { abrirChrome, chromeDisponivel, caminhoChrome };
