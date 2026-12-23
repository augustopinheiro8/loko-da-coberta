// Miolo do carrossel de trailer: sinopse, quem você já conhece e o convite para a matéria.
// Tudo vem do TMDB com frases fixas; o que não tem dado bom fica de fora.
const { porExtenso } = require('./materia');

const FOTO = 'https://image.tmdb.org/t/p/';
const FAMA_MIN = 1500; // votos no TMDB para chamar um trabalho de conhecido
const SIN_MAX = 380;

const L = 48, A = 27;
// Quanto o desenho de `a`, encolhido, aparece dentro de `b` (0 a 1). Ignora brilho: pega a mesma foto clareada ou cortada
function encaixe(a, b) {
  let melhor = 0;
  for (const escala of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
    const w = Math.round(L * escala), h = Math.round(A * escala), p = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.push(a[(y / escala | 0) * L + (x / escala | 0)]);
    const mp = p.reduce((s, v) => s + v, 0) / p.length, vp = p.reduce((s, v) => s + (v - mp) ** 2, 0);
    for (let oy = 0; oy <= A - h; oy++) for (let ox = 0; ox <= L - w; ox++) {
      let s = 0, s2 = 0, c = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = b[(oy + y) * L + ox + x]; s += v; s2 += v * v; c += v * (p[y * w + x] - mp); }
      const vb = s2 - s * s / p.length;
      if (vp > 0 && vb > 0) melhor = Math.max(melhor, c / Math.sqrt(vp * vb));
    }
  }
  return melhor;
}

const CORES_IGUAIS = 0.7, DESENHO_IGUAL = 0.8;
const repetida = (a, b) => a.h.reduce((s, x, k) => s + Math.min(x, b.h[k]), 0) >= CORES_IGUAIS || Math.max(encaixe(a.g, b.g), encaixe(b.g, a.g)) >= DESENHO_IGUAL;

// Tira a mesma arte com outro corte, cor ou brilho
function diferentes(urls, fotos) {
  const ok = [];
  urls.forEach((u, i) => { if (fotos[i] && ok.every(j => !repetida(fotos[i], fotos[j]))) ok.push(i); });
  return ok.map(i => urls[i]);
}

// Até duas fotos oficiais, sem texto e diferentes entre si
async function cenas(chave, nav, tmdb) {
  const { backdrops } = await tmdb(`/${chave}/images`, { include_image_language: 'null' });
  const fotos = backdrops.filter(b => !b.iso_639_1 && b.width >= 1280).slice(0, 8).map(b => b.file_path);
  return diferentes(fotos, await nav.cores(fotos.map(f => `${FOTO}w300${f}`))).slice(0, 2).map(f => `${FOTO}w1280${f}`);
}

// Sinopse da temporada nova; sem ela em português, a da obra com o que já se sabe da estreia
function sinopse(n, sin, temporada) {
  if (temporada?.overview) return { rotulo: `Sinopse da ${n.temp}ª temporada`, texto: temporada.overview };
  if (!sin) return null;
  const eps = temporada?.episodes || [], completa = eps.at(-1)?.episode_type === 'finale'; // sem o último, a lista ainda está pela metade
  const fatos = [completa && `tem ${eps.length} episódios`, temporada?.air_date > n.dia && `estreia em ${porExtenso(temporada.air_date)}`].filter(Boolean).join(' e ');
  return { rotulo: 'Sinopse', texto: sin + (fatos ? ` A ${n.temp}ª temporada ${fatos}.` : '') };
}

const raiz = t => t.toLowerCase().replace(/^(os?|as?|the) /, '').split(/:| - | \d/)[0].trim();

// Dois trabalhos conhecidos em papel de destaque, sem repetir personagem nem franquia
function famosos(creditos, n) {
  const peso = x => x.vote_count * (x.media_type === 'tv' ? Math.sqrt(x.episode_count) : 1);
  const bons = creditos.filter(x => `${x.media_type}/${x.id}` !== n.chave && x.poster_path && x.character && !/\bself\b|uncredited|voice/i.test(x.character)
    && (x.release_date || x.first_air_date || '9') <= n.dia && (x.media_type === 'tv' ? x.episode_count >= 6 : x.order <= 5) && peso(x) >= FAMA_MIN).sort((a, b) => peso(b) - peso(a));
  const ok = [];
  for (const x of bons) {
    const titulo = x.title || x.name, papel = x.character.split(' / ')[0];
    if (ok.length < 2 && /^[\p{Script=Latin}\P{L}]+$/u.test(titulo) && raiz(titulo) !== raiz(n.nome) && ok.every(o => raiz(o.titulo) !== raiz(titulo) && o.papel !== papel)) ok.push({ titulo, papel, poster: x.poster_path });
  }
  return ok;
}

// O primeiro do elenco com foto e trabalho conhecido. Em animação são vozes: não entra ninguém
async function conhecido(n, tmdb) {
  const { cast } = await tmdb(`/${n.chave}/credits`);
  const elenco = cast.slice(0, 3);
  if (elenco.some(p => /voice/i.test(p.character))) return null;
  for (const [i, p] of elenco.entries()) {
    if (!p.profile_path) continue;
    const obras = famosos((await tmdb(`/person/${p.id}/combined_credits`, { language: 'pt-BR' })).cast, n);
    if (obras.length) return { nome: p.name, foto: p.profile_path, obras, protagonista: i === 0 };
  }
  return null;
}

async function miolo(n, sin, foto, tmdb) {
  // Temporada que o TMDB ainda não cadastrou dá 404: segue com a sinopse da obra
  const temporada = n.temp > 1 ? await tmdb(`/${n.chave}/season/${n.temp}`, { language: 'pt-BR' }).catch(() => null) : null;
  const s = sinopse(n, sin, temporada), c = await conhecido(n, tmdb);
  const slides = [];
  if (s && foto && s.texto.length <= SIN_MAX) slides.push({ modelo: 'itemNoticia', args: { rotulo: s.rotulo, titulo: n.nome, texto: s.texto, imagem: foto } });
  if (c) slides.push({ modelo: 'itemConhecido', args: {
    nome: c.nome, foto: `${FOTO}original${c.foto}`, posteres: c.obras.map(o => `${FOTO}w500${o.poster}`),
    texto: `${c.protagonista ? 'Protagonista de' : 'Está em'} “${n.nome}”, também fez ${c.obras.map(o => `“${o.titulo}”`).join(' e ')}.`,
  } });
  return [...slides, { modelo: 'fechoPersonagens', args: { final: 'Já viu o trailer?', pedido: 'Matéria no link da bio' } }];
}

module.exports = { diferentes, encaixe, cenas, sinopse, famosos, conhecido, miolo };
