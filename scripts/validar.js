// Valida data/*.json e os arquivos citados na página. Uso: node scripts/validar.js [pasta]
const fs = require('fs');
const path = require('path');
const { SITUACOES } = require('./regras');

const raiz = process.argv[2] || path.join(__dirname, '..');
const erros = [];
const avisos = [];

const CAMPOS = ['title', 'rating', 'cat', 'catLabel', 'accent', 'synopsis', 'streaming', 'tmdb_id', 'imdb_id'];
const CAMPOS_TIPO = {
  series: ['seasons', 'episodes'],
  filmes: ['year', 'duration', 'oscars'],
};

function ler(nome) {
  try {
    return JSON.parse(fs.readFileSync(path.join(raiz, 'data', nome), 'utf8'));
  } catch (e) {
    erros.push(`data/${nome}: ${e.message}`);
    return null;
  }
}

// Confere a grafia exata: o Windows ignora maiúsculas, o GitHub Pages não.
function existeExato(rel) {
  let dir = raiz;
  for (const parte of rel.split('/')) {
    if (!fs.existsSync(dir) || !fs.readdirSync(dir).includes(parte)) return false;
    dir = path.join(dir, parte);
  }
  return true;
}

const categorias = ler('categorias.json');
for (const tipo of ['series', 'filmes']) {
  const obras = ler(`${tipo}.json`);
  const cats = categorias && categorias[tipo];
  const listaOk = l => Array.isArray(l) && l.length > 0;
  if (!listaOk(cats)) erros.push(`categorias.json: lista "${tipo}" ausente ou vazia`);
  if (!listaOk(obras)) erros.push(`${tipo}.json: deveria ser uma lista com títulos`);
  if (!listaOk(obras) || !listaOk(cats)) continue;

  const rotulos = new Map(cats.map(c => [c.key, c.label]));
  const vistos = new Set();
  const ids = new Set();
  obras.forEach((o, i) => {
    const nome = `${tipo}[${i}] ${o.title}`;
    for (const c of [...CAMPOS, ...CAMPOS_TIPO[tipo]]) {
      if (!(c in o)) erros.push(`${nome}: falta o campo ${c}`);
    }
    if (typeof o.title !== 'string' || !o.title.trim()) erros.push(`${nome}: título vazio`);
    if (o.rating !== null && !(typeof o.rating === 'number' && o.rating >= 0 && o.rating <= 10)) {
      erros.push(`${nome}: rating inválido (${o.rating})`);
    }
    if (!rotulos.has(o.cat)) erros.push(`${nome}: categoria desconhecida (${o.cat})`);
    else if (o.catLabel !== rotulos.get(o.cat)) erros.push(`${nome}: catLabel difere da categoria (${o.catLabel})`);
    for (const c of CAMPOS_TIPO[tipo]) {
      if (o[c] !== null && !(Number.isInteger(o[c]) && o[c] >= 0)) erros.push(`${nome}: ${c} inválido (${o[c]})`);
    }
    // o site mostra os dois juntos: um sem o outro vira "null ep." ou "0h00"
    const [a, b] = CAMPOS_TIPO[tipo];
    if (o[a] !== null && o[b] === null) erros.push(`${nome}: tem ${a} mas não tem ${b}`);
    if (typeof o.synopsis !== 'string') erros.push(`${nome}: synopsis deveria ser texto`);
    if (o.streaming !== null && !(typeof o.streaming === 'string' && o.streaming.trim())) {
      erros.push(`${nome}: streaming deveria ser null ou um nome`);
    }
    // o site insere estes textos como HTML, sem escapar
    for (const c of ['title', 'synopsis', 'streaming', 'accent']) {
      if (String(o[c]).includes('<')) erros.push(`${nome}: ${c} contém "<"`);
    }
    if (o.tmdb_id !== null && !(Number.isInteger(o.tmdb_id) && o.tmdb_id > 0)) erros.push(`${nome}: tmdb_id inválido (${o.tmdb_id})`);
    if (o.tmdb_id !== null && ids.has(o.tmdb_id)) erros.push(`${nome}: tmdb_id repetido (${o.tmdb_id})`);
    ids.add(o.tmdb_id);
    if (o.imdb_id !== null && !/^tt\d+$/.test(o.imdb_id)) erros.push(`${nome}: imdb_id inválido (${o.imdb_id})`);
    if (tipo === 'series' && o.situacao !== null && !SITUACOES.includes(o.situacao)) {
      erros.push(`${nome}: situacao inválida (${o.situacao})`);
    }
    if (vistos.has(o.title)) avisos.push(`${tipo}: título duplicado: ${o.title}`);
    vistos.add(o.title);
  });

  for (const c of cats) {
    const daCat = obras.filter(o => o.cat === c.key);
    const notas = daCat.map(o => o.rating).filter(n => n !== null);
    const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
    if (c.count !== daCat.length) erros.push(`${tipo}/${c.key}: count ${c.count}, real ${daCat.length}`);
    // 0.0051 tolera os dois arredondamentos possíveis de x.xx5
    const avgOk = media === null ? c.avg === null : typeof c.avg === 'number' && Math.abs(c.avg - media) <= 0.0051;
    if (!avgOk) erros.push(`${tipo}/${c.key}: avg ${c.avg}, real ${media}`);
  }
  console.log(`${tipo}: ${obras.length} títulos, ${cats.length} categorias`);
}

// Pôsteres, trailers, dicas e estreias: vão para endereços de imagem e de vídeo na página.
const imagemOk = p => p === null || /^\/[\w-]+\.(jpg|png|svg)$/.test(p);
const midiaOk = m => m && imagemOk(m.p) && imagemOk(m.b) && (m.yt === undefined || (/^[\w-]{11}$/.test(m.yt) && ['dub', 'leg', 'pt', 'orig'].includes(m.fala)));
const midia = ler('midia.json') || {};
for (const [k, m] of Object.entries(midia)) if (!/^(tv|movie)\/\d+$/.test(k) || !midiaOk(m)) erros.push(`midia.json: ${k} inválido`);
const vitrine = ler('vitrine.json') || {};
for (const tipo of ['movie', 'tv']) {
  const ids = vitrine.dicas?.[tipo];
  if (!Array.isArray(ids) || !ids.length || ids.some(i => !midia[`${tipo}/${i}`])) erros.push(`vitrine.json: dicas de ${tipo} inválidas`);
  if (!vitrine.estreias) continue;
  for (const e of vitrine.estreias[tipo] || [null]) if (!midiaOk(e) || !e.t || !e.onde || !Array.isArray(e.gen)) erros.push(`vitrine.json: estreia de ${tipo} inválida (${e?.t})`);
}
for (const [s, p] of Object.entries(vitrine.logos || {})) if (!imagemOk(p)) erros.push(`vitrine.json: logo de ${s} inválido`);

const noticias = fs.existsSync(path.join(raiz, 'data', 'noticias.json')) ? ler('noticias.json') || [] : [];
const enderecos = new Set();
for (const n of noticias) {
  const ok = /^[a-z0-9-]+$/.test(n.slug) && !enderecos.has(n.slug) && /^\d{4}-\d\d-\d\d$/.test(n.dia) && ['filmes', 'series', 'animes', 'premiacoes'].includes(n.grupo) && n.titulo && n.b && midiaOk(n) && n.texto?.length && n.fontes?.every(([, u]) => /^https?:\/\//.test(u)) && (n.tipo !== 'trailer' || n.yt);
  if (!ok) erros.push(`noticias.json: ${n.slug} inválida`);
  enderecos.add(n.slug);
}

const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8') + fs.readFileSync(path.join(raiz, 'js', 'site.js'), 'utf8');
const imagens = new Set(html.match(/(?<=["'])(?:img|css|js)\/[\w./-]+/g) || []);
for (const img of imagens) if (!existeExato(img)) erros.push(`arquivo não encontrado: ${img}`);
console.log(`arquivos citados na página: ${imagens.size}`);

avisos.forEach(a => console.log('AVISO', a));
erros.forEach(e => console.error('ERRO', e));
process.exit(erros.length ? 1 : 0);
