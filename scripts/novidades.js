// Pôsteres, trailers, dicas da semana e estreias. Roda depois de atualizar.js.
// Uso: node --env-file-if-exists=.env scripts/novidades.js [--simular]
const { tmdb, emParalelo } = require('./fontes');
const { ler, lerSeHouver, gravarMidia, gravarVitrine } = require('./dados');
const { plataforma } = require('./regras');

const LIMITE = 0.10;
const POR_SEMANA = 4;
const MAX_ESTREIAS = 8;
const VIDEOS = { language: 'pt-BR', include_video_language: 'pt-BR,pt,en,null' };
// Emissoras no TMDB: o streaming do Brasil só aparece lá depois da estreia.
const EMISSORAS = { 213: 'Netflix', 49: 'HBO Max', 3186: 'HBO Max', 1024: 'Prime Video', 2739: 'Disney+', 2552: 'Apple TV+', 4330: 'Paramount+', 3290: 'Globoplay', 1112: 'Crunchyroll' };
const LOGOS = { 'Netflix': 'Netflix', 'HBO Max': 'HBO Max', 'Disney Plus': 'Disney+', 'Amazon Prime Video': 'Prime Video', 'Paramount Plus': 'Paramount+', 'Crunchyroll': 'Crunchyroll', 'Apple TV+': 'Apple TV+', 'Apple TV': 'Apple TV+', 'Globoplay': 'Globoplay', 'Mercado Play': 'Mercado Play' };
const GENEROS = { 'Action & Adventure': 'Ação e aventura', 'Sci-Fi & Fantasy': 'Ficção e fantasia', 'War & Politics': 'Guerra e política', 'Soap': 'Novela', 'Talk': 'Entrevistas', 'Kids': 'Infantil', 'News': 'Jornalismo' };

const somar = (data, dias) => new Date(Date.parse(data) + dias * 864e5).toISOString().slice(0, 10);
const diaSemana = data => new Date(data).getUTCDay(); // 0 = domingo
const quinta = hoje => somar(hoje, -((diaSemana(hoje) + 3) % 7));
const semana = hoje => { const seg = somar(hoje, -((diaSemana(hoje) + 6) % 7)); return [seg, somar(seg, 6)]; };

// Sorteia n sem repetir até o catálogo inteiro ter passado; aí começa outra volta.
function sortear(ids, usadas, n, acaso = Math.random) {
  const tirar = (de, k) => { const l = [...de], r = []; while (r.length < k && l.length) r.push(l.splice(Math.floor(acaso() * l.length), 1)[0]); return r; };
  const livres = ids.filter(i => !usadas.includes(i));
  if (livres.length >= n) { const r = tirar(livres, n); return { escolhidas: r, usadas: [...usadas, ...r] }; }
  const resto = tirar(ids.filter(i => !livres.includes(i)), n - livres.length);
  return { escolhidas: [...livres, ...resto], usadas: [...livres, ...resto] };
}

const fala = v => v.iso_639_1 !== 'pt' ? 'orig' : /dublad/i.test(v.name) ? 'dub' : /legendad/i.test(v.name) ? 'leg' : 'pt';
// Dublado, legendado, português sem indicação e, por último, o original.
function ordenarTrailers(videos) {
  const peso = v => ({ dub: 0, leg: 100, pt: 200, orig: 400 })[fala(v)]
    + (v.iso_639_1 === 'pt' && v.iso_3166_1 !== 'BR' ? 50 : 0)
    + (/promo|comercial|spot|chamada/i.test(v.name) ? 20 : 0)
    + (v.type === 'Trailer' ? 0 : 10) + (v.official ? 0 : 5);
  return (videos || []).filter(v => v.site === 'YouTube' && ['Trailer', 'Teaser'].includes(v.type) && /^[\w-]{11}$/.test(v.key)).sort((a, b) => peso(a) - peso(b));
}

// O oEmbed público diz se o vídeo existe e aceita ser incorporado. Sem resposta, vale o que já estava no ar.
async function tocaNoYoutube(chave) {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${chave}`, { signal: AbortSignal.timeout(15000) });
  if (r.status === 429 || r.status >= 500) throw new Error(`YouTube: HTTP ${r.status}`);
  return r.ok;
}

async function escolherTrailer(videos, antigo, toca, conferirTudo) {
  for (const v of ordenarTrailers(videos).slice(0, 8)) {
    const igual = antigo && antigo.yt === v.key;
    if (igual && !conferirTudo) return { yt: v.key, fala: fala(v) };
    try { if (await toca(v.key)) return { yt: v.key, fala: fala(v) }; } catch { return antigo && antigo.yt ? { yt: antigo.yt, fala: antigo.fala } : {}; }
  }
  return {};
}

// Título novo ou fonte fora do ar: quem falha fica como estava.
async function midia(dados, anterior, fontes, hoje) {
  const alvos = [...dados.series.map(o => ['tv', o]), ...dados.filmes.map(o => ['movie', o])].filter(([, o]) => o.tmdb_id);
  const nova = {}, falhas = [];
  await emParalelo(alvos, 10, async ([tipo, o]) => {
    const chave = `${tipo}/${o.tmdb_id}`, antes = anterior[chave];
    try {
      const i = await fontes.tmdb(`/${chave}`, { ...VIDEOS, append_to_response: 'videos' });
      let videos = i.videos.results;
      const semPt = !ordenarTrailers(videos).some(v => fala(v) !== 'orig');
      if (tipo === 'tv' && semPt) for (let s = 1; s <= Math.min(o.seasons || 1, 5); s++) {
        const r = await fontes.tmdb(`/tv/${o.tmdb_id}/season/${s}/videos`, VIDEOS).catch(() => ({ results: [] }));
        const pt = ordenarTrailers(r.results).filter(v => fala(v) !== 'orig');
        if (pt.length) { videos = [...videos, ...pt]; break; }
      }
      nova[chave] = {
        p: i.poster_path || antes?.p || null, b: i.backdrop_path || antes?.b || null,
        ano: Number((i.first_air_date || i.release_date || '').slice(0, 4)) || null,
        ...(i.belongs_to_collection && { col: i.belongs_to_collection.id }), // franquia: os cards não usam sequências
        ...await escolherTrailer(videos, antes, fontes.toca, diaSemana(hoje) === 4),
      };
    } catch (e) {
      falhas.push(`${o.title}: ${e.message}`);
      if (antes) nova[chave] = antes;
    }
  });
  if (falhas.length > alvos.length * LIMITE) throw new Error(`${falhas.length} de ${alvos.length} títulos falharam`);
  return { midia: Object.fromEntries(alvos.map(([t, o]) => `${t}/${o.tmdb_id}`).filter(k => nova[k]).map(k => [k, nova[k]])), falhas };
}

function dicas(dados, midia, antes, hoje, acaso) {
  const desde = quinta(hoje);
  const ids = (tipo, lista) => lista.map(o => o.tmdb_id).filter(id => midia[`${tipo}/${id}`]?.b);
  const r = { desde, movie: [], tv: [], usadas: {} };
  for (const [tipo, lista] of [['movie', dados.filmes], ['tv', dados.series]]) {
    const todos = ids(tipo, lista), usadas = (antes?.usadas?.[tipo] || []).filter(i => todos.includes(i));
    const atuais = antes?.desde === desde ? antes[tipo].filter(i => todos.includes(i)) : [];
    if (atuais.length) { r[tipo] = atuais; r.usadas[tipo] = usadas; continue; }
    const s = sortear(todos, usadas, POR_SEMANA, acaso);
    r[tipo] = s.escolhidas; r.usadas[tipo] = s.usadas;
  }
  return r;
}

async function estreias(fontes, hoje) {
  const [de, ate] = semana(hoje), recente = somar(hoje, -365);
  const achar = async (caminho, params, paginas) => {
    const m = new Map();
    for (let page = 1; page <= paginas; page++) for (const x of (await fontes.tmdb(caminho, { ...params, page })).results) m.set(x.id, x);
    return [...m.values()];
  };
  const comum = async i => ({ id: i.id, t: i.title || i.name, gen: i.genres.slice(0, 2).map(g => GENEROS[g.name] || g.name), p: i.poster_path, b: i.backdrop_path, sin: i.overview, pop: i.popularity, ...await escolherTrailer(i.videos.results, null, fontes.toca) });
  const serve = i => i.poster_path && i.backdrop_path && i.overview; // sem sinopse em português costuma ser título que não chega aqui
  const filmes = [], series = [];

  const br = { language: 'pt-BR', region: 'BR', 'release_date.gte': de, 'release_date.lte': ate, sort_by: 'popularity.desc' };
  const cand = new Map();
  for (const tipo of ['2|3', '4']) for (const m of await achar('/discover/movie', { ...br, with_release_type: tipo }, 3)) cand.set(m.id, m);
  await emParalelo([...cand.keys()], 10, async id => {
    const i = await fontes.tmdb(`/movie/${id}`, { ...VIDEOS, append_to_response: 'release_dates,watch/providers,videos' });
    if ((i.release_date || '') < recente || !serve(i)) return; // reestreia
    const datas = (i.release_dates.results.find(x => x.iso_3166_1 === 'BR')?.release_dates || []).map(x => ({ tipo: x.type, data: x.release_date.slice(0, 10) }));
    const r = datas.find(x => x.data >= de && x.data <= ate && [2, 3, 4].includes(x.tipo));
    if (r) filmes.push({ ...await comum(i), data: r.data, onde: r.tipo === 4 ? plataforma(null, i['watch/providers'].results.BR) || 'Digital' : 'Cinema', dur: i.runtime || null });
  });
  await emParalelo(await achar('/discover/tv', { language: 'pt-BR', with_networks: Object.keys(EMISSORAS).join('|'), 'air_date.gte': de, 'air_date.lte': ate, sort_by: 'popularity.desc' }, 4), 10, async ({ id }) => {
    const i = await fontes.tmdb(`/tv/${id}`, { ...VIDEOS, append_to_response: 'videos' });
    const s = i.seasons.find(x => x.season_number > 0 && x.air_date >= de && x.air_date <= ate);
    const onde = i.networks.map(n => EMISSORAS[n.id]).find(Boolean);
    if (s && onde && serve(i)) series.push({ ...await comum(i), data: s.air_date, onde, temp: s.season_number });
  });
  const corte = l => l.sort((a, b) => b.pop - a.pop).slice(0, MAX_ESTREIAS).map(({ pop, ...e }) => e);
  if (!filmes.length && !series.length) throw new Error('nenhuma estreia encontrada');
  return { de, ate, movie: corte(filmes), tv: corte(series) };
}

async function logos(fontes) {
  const r = {};
  for (const t of ['movie', 'tv']) for (const x of (await fontes.tmdb(`/watch/providers/${t}`, { watch_region: 'BR' })).results) if (LOGOS[x.provider_name]) r[LOGOS[x.provider_name]] ??= x.logo_path;
  return r;
}

async function rodada(dados, antes, fontes, hoje, acaso) {
  const avisos = [];
  const tentar = async (nome, fn, reserva) => { try { return await fn(); } catch (e) { avisos.push(`${nome} não atualizado (${e.message})`); return reserva; } };
  const m = await midia(dados, antes.midia, fontes, hoje);
  avisos.push(...m.falhas);
  const v = antes.vitrine;
  return {
    midia: m.midia, avisos,
    vitrine: {
      logos: { ...v.logos, ...await tentar('logos', () => logos(fontes), {}) },
      dicas: dicas(dados, m.midia, v.dicas, hoje, acaso),
      estreias: await tentar('estreias', () => estreias(fontes, hoje), v.estreias || null),
    },
  };
}

async function main() {
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const dados = { series: ler('series'), filmes: ler('filmes') };
  const antes = { midia: lerSeHouver('midia', {}), vitrine: lerSeHouver('vitrine', {}) };
  const r = await rodada(dados, antes, { tmdb, toca: tocaNoYoutube }, hoje);
  const c = {};
  for (const x of Object.values(r.midia)) c[x.fala || 'sem'] = (c[x.fala || 'sem'] || 0) + 1;
  console.log(`Novidades de ${hoje}\nTrailers:`, c, '\nDicas desde', r.vitrine.dicas.desde, r.vitrine.dicas.movie, r.vitrine.dicas.tv);
  const e = r.vitrine.estreias;
  if (e) console.log(`Estreias de ${e.de} a ${e.ate}:`, [...e.movie, ...e.tv].map(x => `${x.t} (${x.onde})`).join(', '));
  r.avisos.forEach(a => console.log('AVISO', a));
  if (process.argv.includes('--simular')) return;
  gravarMidia(r.midia);
  gravarVitrine(r.vitrine);
}

if (require.main === module) main().catch(e => { console.error(`Novidades não gravadas: ${e.message}`); process.exitCode = 1; });

module.exports = { tocaNoYoutube, quinta, semana, sortear, ordenarTrailers, fala, escolherTrailer, dicas, rodada };
