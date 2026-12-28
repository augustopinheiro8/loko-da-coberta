// Confirma no TMDB o que as manchetes dizem e monta o texto do card com frases fixas.
// Datas, nomes e números de temporada vêm só do TMDB. Sem confirmação, não vira card (devolve { motivo }).
const { ordenarTrailers } = require('../novidades');

const FONTES_MIN = 3, FONTES_MIN_BASE = 2, POP_MIN = 25;
const DIA_MS = 864e5;
// Só mostra o ano quando a data está longe
const brasileira = (d, hoje) => `${d.slice(8, 10)}/${d.slice(5, 7)}${Date.parse(d) - Date.parse(hoje) < 180 * DIA_MS ? '' : `/${d.slice(0, 4)}`}`;

const dataBR = async (chave, tmdb) => {
  const br = (await tmdb(`/${chave}/release_dates`)).results.find(r => r.iso_3166_1 === 'BR');
  return br?.release_dates.filter(d => d.type === 2 || d.type === 3).map(d => d.release_date.slice(0, 10)).sort()[0] || null;
};

// Pessoa que abre a manchete ("Stanley Tucci Joins 'MobLand'"): precisa existir no TMDB com o mesmo nome
async function pessoa(artigos, tmdb) {
  for (const a of artigos) {
    const nome = /^(?:[^:|]{0,40}[:|] )?((?:\p{Lu}[\p{L}'.-]+ ){1,3}\p{Lu}[\p{L}'.-]+) (?:[Jj]oins?|[Cc]ast|[Tt]o [Ss]tar|[Ss]et to [Ss]tar|entra|é confirmad|confirmad)/u.exec(a.titulo.replace(/’/g, "'"))?.[1];
    if (!nome) continue;
    const p = (await tmdb('/search/person', { query: nome })).results.find(x => x.name.toLowerCase() === nome.toLowerCase());
    if (p) return p.name;
  }
  return null;
}

async function confirmar(fato, { tmdb, hoje, nomeCerto = {} }) {
  const { tipo, obra, fontes, artigos } = fato;
  if (fontes < (obra.daBase ? FONTES_MIN_BASE : FONTES_MIN)) return { motivo: `só ${fontes} fonte(s)` };
  if (!obra.daBase && obra.pop < POP_MIN) return { motivo: 'obra pouco conhecida' };
  const serie = obra.chave.startsWith('tv/');
  const d = await tmdb(`/${obra.chave}`, { language: 'pt-BR' });
  const nome = nomeCerto[obra.chave] || d.title || d.name;
  const saiuAte = serie ? d.last_episode_to_air?.season_number || 0 : null;
  const proxima = serie && d.next_episode_to_air?.episode_number === 1 ? d.next_episode_to_air : null;
  const inedito = serie ? null : d.release_date > hoje;
  const pronto = (titulo, detalhe, extra) => ({ ...extra, dia: hoje, id: fato.id, tipo, chave: obra.chave, nome, titulo, detalhe: detalhe || null, anime: serie && d.original_language === 'ja' && d.genres.some(g => g.id === 16) });
  const estreia = async () => {
    if (serie) return proxima && proxima.air_date > hoje ? `Estreia em ${brasileira(proxima.air_date, hoje)}` : null;
    const dia = await dataBR(obra.chave, tmdb);
    return dia && dia > hoje ? `Nos cinemas em ${brasileira(dia, hoje)}` : null;
  };

  if (tipo === 'trailer') {
    const temp = serie ? fato.temporada || saiuAte + 1 : null;
    if (serie ? temp <= saiuAte : !inedito) return { motivo: 'obra já lançada' };
    const caminho = serie && temp > 1 ? `/${obra.chave}/season/${temp}/videos` : `/${obra.chave}/videos`;
    const idiomas = [...new Set(['pt', 'en', d.original_language])].join(',');
    // Temporada que o TMDB ainda não cadastrou dá 404: é notícia sem confirmação, não falha da rodada
    const videos = (await tmdb(caminho, { include_video_language: idiomas }).catch(e => { if (e.message.endsWith('HTTP 404')) return { results: [] }; throw e; })).results;
    // Dublado ou legendado na frente do original
    const novo = ordenarTrailers(videos.filter(v => v.official && Date.parse(hoje) - Date.parse(v.published_at) < 5 * DIA_MS))[0];
    if (!novo) return { motivo: 'o TMDB não tem trailer novo' };
    const o = novo.type === 'Teaser' ? 'teaser' : 'trailer';
    return pronto(temp > 1 ? `Saiu o ${o} da ${temp}ª temporada de “${nome}”` : `Saiu o ${o} de “${nome}”`, await estreia(), { video: novo, temp });
  }
  if (tipo === 'renovada') {
    if (!serie || ['Canceled', 'Ended'].includes(d.status)) return { motivo: 'o TMDB não confirma a renovação' };
    const temp = fato.temporada;
    if (!temp || temp !== saiuAte + 1) return { motivo: `temporada ${temp} não é a seguinte (saíram ${saiuAte})` };
    return pronto(`A série “${nome}” vai ter ${temp}ª temporada`, d.networks?.[0] ? `Renovada: ${d.networks[0].name}` : null, { temp });
  }
  if (tipo === 'cancelada') {
    if (!serie || d.status !== 'Canceled') return { motivo: 'o TMDB não confirma o cancelamento' };
    return pronto(`A série “${nome}” foi cancelada`, `Fim depois de ${saiuAte} ${saiuAte > 1 ? 'temporadas' : 'temporada'}`);
  }
  if (tipo === 'data') {
    const quando = await estreia();
    if (!quando) return { motivo: 'o TMDB não tem a data' };
    return pronto(proxima?.season_number > 1 ? `A ${proxima.season_number}ª temporada de “${nome}” já tem data` : `“${nome}” já tem data de estreia`, quando);
  }
  if (tipo === 'bilheteria') {
    if (serie || inedito || !fato.bilhoes) return { motivo: 'não é marca de bilheteria' };
    // A manchete pode falar de meta ou de custo ("precisa de US$ 2,5 bilhões para se pagar"): quem confirma é o valor do TMDB
    if (!(d.revenue >= fato.bilhoes * 1e9)) return { motivo: `o TMDB mostra US$ ${d.revenue || 0}` };
    return pronto(`“${nome}” passa de US$ ${fato.bilhoes} ${fato.bilhoes > 1 ? 'bilhões' : 'bilhão'}`, 'Bilheteria mundial');
  }
  if (tipo === 'elenco') {
    const quem = await pessoa(artigos, tmdb);
    if (!quem) return { motivo: 'não achei a pessoa no TMDB' };
    if (serie ? d.status === 'Ended' : !inedito) return { motivo: 'obra já lançada' };
    return pronto(`${quem} entra no elenco de “${nome}”`, serie && proxima ? await estreia() : null);
  }
  return { motivo: 'assunto sem regra' };
}

module.exports = { confirmar, dataBR };
