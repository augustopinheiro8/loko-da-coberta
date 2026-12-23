// Fontes do robô de notícias: lista de artigos do GDELT (uso livre com crédito e link) e títulos do TMDB.
const zlib = require('zlib');
const { tmdb, emParalelo } = require('../fontes');

// Um arquivo por minuto, e a maioria dos minutos não tem arquivo (404 é normal). Alguns erros passam; muitos param tudo
async function artigos({ horas, agora = Date.now(), buscar = fetch }) {
  const minutos = Array.from({ length: horas * 60 }, (_, i) => new Date(agora - i * 6e4).toISOString().replace(/\D/g, '').slice(0, 12));
  const porUrl = new Map();
  let lidos = 0, erros = 0;
  await emParalelo(minutos, 24, async m => {
    try {
      const r = await buscar(`http://data.gdeltproject.org/gdeltv3/gal/${m}00.gal.json.gz`, { signal: AbortSignal.timeout(20000) });
      const corpo = Buffer.from(await r.arrayBuffer());
      if (r.status === 404) return;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      for (const linha of zlib.gunzipSync(corpo).toString('utf8').split('\n')) {
        if (!linha) continue;
        const a = JSON.parse(linha);
        if (a.title && (a.lang === 'en' || a.lang === 'pt')) porUrl.set(a.url, { titulo: a.title, site: a.domain, url: a.url, data: a.date });
      }
      lidos++;
    } catch { erros++; }
  });
  if (lidos < horas * 4) throw new Error(`GDELT incompleto: ${lidos} arquivos lidos e ${erros} erros em ${horas} h`);
  return [...porUrl.values()];
}

// Obras que podem virar notícia: tudo da base e o que está em alta no TMDB, com nome em inglês e em português
const LISTAS = [
  ['movie', '/movie/popular', 5], ['movie', '/movie/upcoming', 5], ['movie', '/movie/now_playing', 3], ['movie', '/trending/movie/week', 5],
  ['tv', '/tv/popular', 5], ['tv', '/trending/tv/week', 5], ['tv', '/tv/on_the_air', 5],
  ['tv', '/discover/tv', 5, { with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc' }],
];
async function indice(base) {
  const obras = new Map();
  const juntar = (tipo, x, daBase) => {
    const chave = `${tipo}/${x.id}`;
    const o = obras.get(chave) || { chave, nomes: [], pop: 0, daBase: false };
    o.nomes.push(x.title || x.name, x.original_title || x.original_name);
    o.pop = Math.max(o.pop, x.popularity || 0);
    o.daBase ||= daBase;
    obras.set(chave, o);
  };
  const pedidos = LISTAS.flatMap(([tipo, caminho, paginas, filtro]) => ['en-US', 'pt-BR'].flatMap(language =>
    Array.from({ length: paginas }, (_, i) => async () => (await tmdb(caminho, { language, page: i + 1, ...filtro })).results.forEach(x => juntar(tipo, x, false)))));
  pedidos.push(...base.map(chave => async () => {
    for (const language of ['en-US', 'pt-BR']) juntar(chave.split('/')[0], await tmdb(`/${chave}`, { language }), true);
  }));
  await emParalelo(pedidos, 12, f => f());
  return [...obras.values()];
}

module.exports = { artigos, indice };
