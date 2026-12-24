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
  const txts = [...ab.querySelectorAll('.txt')];
  if (ab.scrollHeight > ab.clientHeight + 1) p.push('texto vazou: altura ' + ab.scrollHeight + '/' + ab.clientHeight);
  for (const el of ab.querySelectorAll('.txt, .txt *')) {
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') p.push('texto vazou: largura em ' + (el.className || el.tagName));
    const r = el.getBoundingClientRect();
    if (r.width && (r.left < 34 || r.right > W - 34 || r.top < topo || r.bottom > H - base)) p.push('texto fora da área segura: ' + (el.className || el.tagName));
  }
  // cada foto vem logo antes do seu texto (o embate tem dois pares)
  [...ab.querySelectorAll('.foto')].forEach((foto, i) => {
    if (foto.offsetParent !== null && txts[i].getBoundingClientRect().top < foto.getBoundingClientRect().bottom - 1) p.push('texto vazou: em cima da foto');
  });
  return [...new Set(p)];
})()`;

async function abrirChrome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loko-chrome-'));
  const proc = spawn(caminhoChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
  let erroAoAbrir = null;
  proc.on('error', e => { erroAoAbrir = e; });
  const limpar = () => { if (proc.exitCode === null) proc.kill(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  const arquivo = path.join(dir, 'DevToolsActivePort');
  // Até 60 s: em 24/12/2026 o servidor do GitHub levou mais de 15 s para abrir o Chrome
  // O arquivo pode aparecer antes de estar completo: espera as duas linhas (porta e caminho)
  let porta, caminho;
  for (let i = 0; i < 600 && !erroAoAbrir && !caminho; i++) {
    await esperar(100);
    if (fs.existsSync(arquivo)) [porta, caminho] = fs.readFileSync(arquivo, 'utf8').trim().split('\n');
  }
  if (!caminho) { limpar(); throw new Error('Chrome não abriu a porta de depuração' + (erroAoAbrir ? ': ' + erroAoAbrir.message : '')); }
  const ws = new WebSocket(`ws://127.0.0.1:${porta}${caminho}`);
  try {
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = () => erro(new Error('falha ao conectar no Chrome')); });
  } catch (e) { limpar(); throw e; }

  let id = 0;
  const pendentes = new Map();
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    const p = pendentes.get(msg.id);
    if (!p) return;
    pendentes.delete(msg.id);
    if (msg.error) p.erro(new Error(msg.error.message)); else p.ok(msg.result);
  };
  // Chrome que cai não pode travar o job: conexão fechada ou comando sem resposta em 30 s rejeitam
  let fechado = false;
  ws.onclose = () => {
    fechado = true;
    for (const p of pendentes.values()) p.erro(new Error('conexão com o Chrome caiu'));
    pendentes.clear();
  };
  const enviar = (method, params = {}, sessionId) => new Promise((ok, erro) => {
    if (fechado) return erro(new Error('conexão com o Chrome caiu'));
    const n = ++id;
    const t = setTimeout(() => { pendentes.delete(n); erro(new Error(`Chrome não respondeu: ${method}`)); }, 30000);
    pendentes.set(n, { ok: v => { clearTimeout(t); ok(v); }, erro: e => { clearTimeout(t); erro(e); } });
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

  // Resumo de cada foto para achar repetidas: h = cores (histograma), g = desenho em cinza, 48x27; null se a foto não abre
  async function cores(urls) {
    const { targetId } = await enviar('Target.createTarget', { url: 'about:blank' });
    try {
      const { sessionId } = await enviar('Target.attachToTarget', { targetId, flatten: true });
      const r = await enviar('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `Promise.all(${JSON.stringify(urls)}.map(async u => {
        try {
          const b = await createImageBitmap(await (await fetch(u, { signal: AbortSignal.timeout(15000) })).blob()), c = new OffscreenCanvas(96, 54).getContext('2d'), h = Array(512).fill(0), g = Array(1296).fill(0);
          c.drawImage(b, 0, 0, 96, 54);
          const d = c.getImageData(0, 0, 96, 54).data;
          for (let i = 0; i < d.length; i += 4) {
            h[(d[i] >> 5) * 64 + (d[i + 1] >> 5) * 8 + (d[i + 2] >> 5)] += 1 / 5184;
            const n = i / 4;
            g[(n / 192 | 0) * 48 + (n % 96 >> 1)] += (d[i] + d[i + 1] + d[i + 2]) / 12;
          }
          return { h, g: g.map(Math.round) };
        } catch { return null; }
      }))` }, sessionId);
      if (r.exceptionDetails) throw new Error('não deu para comparar as fotos');
      return r.result.value;
    } finally {
      await enviar('Target.closeTarget', { targetId }).catch(() => {});
    }
  }

  async function fechar() {
    await enviar('Browser.close').catch(() => {});
    ws.close();
    for (let i = 0; i < 30 && proc.exitCode === null; i++) await esperar(100);
    limpar();
  }

  return { capturar, cores, fechar, pid: proc.pid };
}

module.exports = { abrirChrome, chromeDisponivel, caminhoChrome };
