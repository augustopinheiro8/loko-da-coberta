// Junta os fatos de uma obra: catálogo, TMDB, parcerias da equipe e Wikipédia
const { tmdb } = require('../../fontes');
const { pegar, completar, baixarLista, naWikidata } = require('../../oscars');
const { ler } = require('../../dados');
let lista; // uma leitura só da lista de vencedores
async function oscars(x) {
  const o = base[`movie/${x.id}`]?.oscars;
  if (o !== undefined && o !== null) return o;
  const f = { oscars: null, tmdb_id: x.id, imdb_id: (await tmdb(`/movie/${x.id}/external_ids`)).imdb_id, year: Number(x.release_date.slice(0, 4)) };
  await completar([f], { tmdb, baixarLista: () => lista ??= baixarLista(), naWikidata });
  return f.oscars;
}
const base = Object.fromEntries(['filmes', 'series'].flatMap(l => ler(l).map(o => [`${l === 'filmes' ? 'movie' : 'tv'}/${o.tmdb_id}`, o])));
const data = d => d && d.split('-').reverse().join('/');
const wiki = (host, p) => pegar(`https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...p })}`);

async function parcerias(direcao, elenco, atual) {
  const saida = [];
  for (const d of direcao) {
    const dirigiu = new Map((await tmdb(`/person/${d.id}/movie_credits`, { language: 'pt-BR' })).crew.filter(x => x.job === 'Director' && x.release_date).map(x => [x.id, x]));
    for (const a of elenco) {
      const juntos = (await tmdb(`/person/${a.id}/movie_credits`, { language: 'pt-BR' })).cast.filter(x => dirigiu.has(x.id) && x.id !== atual && x.vote_count > 300 && !/self|uncredited|voice/i.test(x.character));
      const nota = new Map();
      for (const x of juntos) nota.set(x.id, await oscars(x));
      if (juntos.length) saida.push(`${a.name} também está em outros filmes dirigidos por ${d.name}: ${juntos.map(x => { const o = nota.get(x.id); return `“${x.title}” (${x.release_date.slice(0, 4)}${o ? `, ${o} Oscar${o > 1 ? 's' : ''} no total do filme` : ''})`; }).join(', ')}.`);
    }
  }
  return saida;
}

// A opinião da crítica fica numa subseção, às vezes longe do começo
const critica = t => t.split(/\n(?===+ [^=])/).filter(p => /critical|critics|reviews|^=+ reception/i.test(p.split('\n')[0])).join('\n').slice(0, 6000);

async function wikipedia(tipo, id) {
  const { wikidata_id: q } = await tmdb(`/${tipo}/${id}/external_ids`);
  if (!q) return null;
  const titulo = (await wiki('www.wikidata.org', { action: 'wbgetentities', props: 'sitelinks', ids: q })).entities[q]?.sitelinks?.enwiki?.title;
  if (!titulo) return null;
  const texto = (await wiki('en.wikipedia.org', { action: 'query', prop: 'extracts', explaintext: '1', titles: titulo })).query.pages[0].extract || '';
  // Só o que não conta a história: nada de "Plot"
  const partes = texto.split(/\n(?=== [^=])/), pega = r => partes.filter(p => r.test(p.split('\n')[0])).join('\n');
  return { url: `https://en.wikipedia.org/wiki/${encodeURIComponent(titulo.replaceAll(' ', '_'))}`, abertura: partes[0].slice(0, 2500), producao: pega(/production|development|background/i).slice(0, 5000), recepcao: critica(texto), lancamento: pega(/release|accolades|awards/i).slice(0, 3000) };
}

async function fatos(chave, noticia) {
  const [tipo, id] = chave.split('/'), idNum = Number(id), o = base[chave], serie = tipo === 'tv';
  const d = await tmdb(`/${chave}`, { language: 'pt-BR', append_to_response: 'credits,release_dates' });
  const equipe = (...c) => [...new Set(d.credits.crew.filter(x => c.includes(x.job)).map(x => x.name))].join(', ');
  const direcao = d.credits.crew.filter(x => x.job === 'Director').slice(0, 2), elenco = d.credits.cast.slice(0, 8);
  const roteiro = d.credits.crew.filter(x => ['Writer', 'Screenplay'].includes(x.job)).slice(0, 2);
  const w = await wikipedia(tipo, id);
  const linhas = [
    noticia && `NOTÍCIA (${data(noticia.dia)}): ${noticia.titulo}. ${noticia.detalhe || ''} ${noticia.texto.join(' ')}`,
    `Título: ${o?.title || d.title || d.name}. Original: ${d.original_title || d.original_name}. Tipo: ${serie ? 'série' : 'filme'}. País: ${(d.production_countries || []).map(p => p.name).join(', ')}`,
    `Sinopse: ${o?.synopsis || d.overview}`, d.overview !== o?.synopsis && d.overview && `Sinopse do TMDB: ${d.overview}`,
    `Gêneros: ${d.genres.map(g => g.name).join(', ')}`,
    serie ? `Temporadas: ${d.number_of_seasons}. Episódios: ${d.number_of_episodes}. Primeiro episódio: ${data(d.first_air_date)}. Último exibido: ${data(d.last_air_date)}. Situação no TMDB: ${d.status}. Criação: ${d.created_by.map(x => x.name).join(', ')}. Emissora original: ${d.networks.map(x => x.name).join(', ')}` : `Lançamento original: ${data(d.release_date)}. Duração: ${d.runtime} min. Bilheteria mundial (TMDB): ${d.revenue || 'sem dado'}`,
    equipe('Director') && `Direção: ${equipe('Director')}`, equipe('Writer', 'Screenplay') && `Roteiro: ${equipe('Writer', 'Screenplay')}`,
    equipe('Original Music Composer') && `Trilha: ${equipe('Original Music Composer')}`, equipe('Novel', 'Book', 'Comic Book') && `Baseado na obra de: ${equipe('Novel', 'Book', 'Comic Book')}`,
    `Elenco: ${elenco.map(x => `${x.name} (${x.character})`).join('; ')}`,
    ...await parcerias([...direcao, ...roteiro.filter(r => !direcao.some(x => x.id === r.id))], elenco.slice(0, 4), tipo === 'movie' && idNum),
    o && `Nosso catálogo: nota IMDb ${o.rating ?? 'sem nota'}; onde ver no Brasil: ${o.streaming || 'não confirmado'}${o.oscars ? `; Oscars ganhos: ${o.oscars}` : ''}`,
    w && `Wikipédia, abertura: ${w.abertura}`, w?.producao && `Wikipédia, produção: ${w.producao}`, w?.recepcao && `Wikipédia, crítica: ${w.recepcao}`, w?.lancamento && `Wikipédia, lançamento e prêmios: ${w.lancamento}`,
  ].filter(Boolean);
  return { chave, titulo: o?.title || d.title || d.name, modelo: noticia ? 'noticia' : 'por-que-assistir', wikipedia: w?.url || null, texto: linhas.map((l, i) => `[F${i + 1}] ${l}`).join('\n') };
}

module.exports = { fatos };
