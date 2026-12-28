// Monta a matéria do site com frases fixas. Só entra o que o TMDB tem ou o que as manchetes confirmaram.
const { tocaNoYoutube, escolherTrailer, fala } = require('../novidades');
const { dataBR } = require('./confirmar');

const DIAS_REPETE = 60;
const slug = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const porExtenso = d => new Date(d + 'T12:00Z').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const juntar = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`;

// Um link por site, os brasileiros primeiro
function fontesDe(artigos) {
  const vistos = new Map();
  for (const a of artigos) {
    const site = new URL(a.url).hostname.replace(/^www\./, '');
    if (!vistos.has(site)) vistos.set(site, a.url);
  }
  return [...vistos].sort((a, b) => b[0].endsWith('.br') - a[0].endsWith('.br')).slice(0, 4);
}

function frases(n, d, br) {
  const serie = n.chave.startsWith('tv/'), x = `“${n.nome}”`, prox = serie && d.next_episode_to_air?.episode_number === 1 ? d.next_episode_to_air : null;
  const quando = serie ? prox && `${prox.season_number > 1 ? `A ${prox.season_number}ª temporada` : 'A série'} estreia em ${porExtenso(prox.air_date)}.`
    : br && (br > n.dia ? `O filme chega aos cinemas do Brasil em ${porExtenso(br)}.` : `O filme estreou nos cinemas do Brasil em ${porExtenso(br)}.`);
  const abre = {
    materia: () => '',
    trailer: () => `O ${n.video?.type === 'Teaser' ? 'teaser' : 'trailer'} oficial ${n.temp > 1 ? `da ${n.temp}ª temporada ` : ''}de ${x} foi publicado em ${porExtenso(n.video.published_at.slice(0, 10))}.`,
    renovada: () => `${x} foi renovada e vai ter ${n.temp}ª temporada.${prox ? '' : ' A data de estreia ainda não foi confirmada.'}`,
    cancelada: () => `${x} foi cancelada e não vai ter nova temporada. Ao todo, foram ${d.number_of_seasons} ${d.number_of_seasons > 1 ? 'temporadas' : 'temporada'} e ${d.number_of_episodes} episódios.`,
    data: () => `A estreia de ${x} foi marcada.`,
    bilheteria: () => `${n.titulo} na bilheteria mundial.`,
    elenco: () => `${n.titulo}.`,
  }[n.tipo]();
  const direcao = serie ? [] : d.credits.crew.filter(p => p.job === 'Director').map(p => p.name).slice(0, 2);
  const elenco = d.credits.cast.slice(0, 3).map(p => p.name);
  const gente = [direcao.length && `A direção é de ${juntar(direcao)}`, elenco.length && `${direcao.length ? 'com' : 'No elenco estão'} ${juntar(elenco)}${direcao.length ? ' no elenco' : ''}`].filter(Boolean).join(', ');
  return [[abre, n.tipo !== 'cancelada' && quando].filter(Boolean).join(' '), gente && gente + '.'].filter(Boolean);
}

async function materia(n, artigos, { tmdb, base, toca = tocaNoYoutube }) {
  const d = await tmdb(`/${n.chave}`, { language: 'pt-BR', include_video_language: 'pt-BR,pt,en,null', append_to_response: 'credits,videos' });
  if (!d.backdrop_path) return { motivo: 'sem foto para a matéria' };
  let video = {};
  if (n.tipo === 'trailer') {
    // A notícia é o vídeo: sem ele tocando na página, não há matéria nem post
    if (!await toca(n.video.key)) return { motivo: 'o trailer não toca fora do YouTube' };
    video = { yt: n.video.key, fala: fala(n.video) };
  } else video = await escolherTrailer(d.videos.results, null, toca);
  const obra = base.find(b => b.chave === n.chave)?.obra;
  const br = n.chave.startsWith('movie/') ? await dataBR(n.chave, tmdb) : null;
  const anime = d.original_language === 'ja' && d.genres.some(g => g.id === 16);
  return {
    slug: slug(n.titulo), dia: n.dia, grupo: anime ? 'animes' : n.chave.startsWith('tv/') ? 'series' : 'filmes', tipo: n.tipo, titulo: n.titulo, detalhe: n.detalhe,
    texto: frases(n, d, br), chave: n.chave, nome: n.nome, sin: obra?.synopsis || d.overview || null, b: d.backdrop_path, p: d.poster_path || null, ...video, fontes: fontesDe(artigos),
  };
}

// Mais nova primeiro. O mesmo título não volta em 60 dias; depois disso ganha a data no endereço.
function juntarNoticias(antigas, novas) {
  const saida = [...antigas];
  for (const n of novas) {
    const igual = saida.find(a => a.titulo === n.titulo);
    if (igual && Date.parse(n.dia) - Date.parse(igual.dia) < DIAS_REPETE * 864e5) continue;
    saida.unshift(igual ? { ...n, slug: `${n.slug}-${n.dia}` } : n);
  }
  return saida.sort((a, b) => b.dia.localeCompare(a.dia));
}

module.exports = { materia, juntarNoticias, slug, porExtenso };
