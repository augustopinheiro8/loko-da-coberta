// Valida data/*.json e as imagens citadas no index.html. Uso: node scripts/validar.js [pasta]
const fs = require('fs');
const path = require('path');

const raiz = process.argv[2] || path.join(__dirname, '..');
const erros = [];
const avisos = [];

const CAMPOS = ['title', 'rating', 'cat', 'catLabel', 'accent', 'synopsis', 'streaming'];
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
  if (categorias && !Array.isArray(cats)) erros.push(`categorias.json: falta a lista "${tipo}"`);
  if (obras && !Array.isArray(obras)) erros.push(`${tipo}.json: deveria ser uma lista`);
  if (!Array.isArray(obras) || !Array.isArray(cats)) continue;

  const chaves = new Set(cats.map(c => c.key));
  const vistos = new Set();
  obras.forEach((o, i) => {
    const nome = `${tipo}[${i}] ${o.title}`;
    for (const c of [...CAMPOS, ...CAMPOS_TIPO[tipo]]) {
      if (!(c in o)) erros.push(`${nome}: falta o campo ${c}`);
    }
    if (typeof o.title !== 'string' || !o.title.trim()) erros.push(`${nome}: título vazio`);
    if (o.rating !== null && !(typeof o.rating === 'number' && o.rating >= 0 && o.rating <= 10)) {
      erros.push(`${nome}: rating inválido (${o.rating})`);
    }
    if (!chaves.has(o.cat)) erros.push(`${nome}: categoria desconhecida (${o.cat})`);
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

const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const imagens = new Set(html.match(/img\/[\w\/-]+\.(?:webp|svg|png|jpg)/g) || []);
for (const img of imagens) if (!existeExato(img)) erros.push(`imagem não encontrada: ${img}`);
console.log(`imagens citadas no index.html: ${imagens.size}`);

avisos.forEach(a => console.log('AVISO', a));
erros.forEach(e => console.error('ERRO', e));
process.exit(erros.length ? 1 : 0);
