// Vitórias no Oscar (o TMDB não informa): lista de vencedores da Wikipédia em inglês, conferida com a Wikidata.
const AGENTE = { 'User-Agent': 'CatalogoFilmes/1.0' };
const simples = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&amp;|&/g, 'and').replace(/&#0?39;|&quot;/g, '').replace(/[^a-z0-9]/g, '');
const texto = h => h.replace(/<sup[\s\S]*?<\/sup>/g, '').replace(/<[^>]+>/g, '').trim();

// Linhas da tabela: artigo, título, ano e prêmios competitivos ("3 (1)" = 3 mais 1 honorário, que não conta).
function lerLista(html) {
  const lista = [];
  for (const [linha] of html.matchAll(/<tr[\s\S]*?<\/tr>/g)) {
    const c = [...linha.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    const artigo = /<a [^>]*title="([^"]+)"/.exec(c[0] || ''), ano = /\d{4}/.exec(texto(c[1] || '')), premios = /^\d+/.exec(texto(c[2] || ''));
    if (artigo && ano && premios) lista.push({ artigo: simples(artigo[1]), titulo: simples(texto(/<a [^>]*>[\s\S]*?<\/a>/.exec(c[0])[0])), ano: Number(ano[0]), premios: Number(premios[0]) });
  }
  if (lista.length < 1300) throw new Error(`lista do Oscar veio incompleta (${lista.length} filmes)`);
  return lista;
}

// filme: { titulos, ano }; wiki: { artigo, premios } ou undefined. null = não dá para afirmar.
function contar(lista, filme, wiki) {
  const titulos = filme.titulos.map(simples).filter(Boolean);
  const achado = (wiki?.artigo && lista.find(l => l.artigo === simples(wiki.artigo) && Math.abs(l.ano - filme.ano) <= 2))
    || lista.find(l => Math.abs(l.ano - filme.ano) <= 1 && titulos.includes(l.titulo));
  if (achado) return achado.premios;
  // Zero só quando as duas fontes concordam e a cerimônia daquele ano já passou.
  return wiki && !wiki.premios && filme.ano < Math.max(...lista.map(l => l.ano)) ? 0 : null;
}

async function pegar(url, opcoes = {}) {
  const r = await fetch(url, { ...opcoes, headers: { ...AGENTE, ...opcoes.headers }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${new URL(url).host}: HTTP ${r.status}`);
  return r.json();
}
const baixarLista = async () => lerLista((await pegar('https://en.wikipedia.org/w/api.php?action=parse&page=List_of_Academy_Award%E2%80%93winning_films&prop=text&format=json&formatversion=2&redirects=1')).parse.text);

// Map imdb_id -> { artigo, premios }
async function naWikidata(ids) {
  const q = `SELECT ?imdb (SAMPLE(?t) AS ?artigo) (COUNT(DISTINCT ?a) AS ?premios) WHERE { VALUES ?imdb { ${ids.map(i => `"${i}"`).join(' ')} } ?f wdt:P345 ?imdb.
    OPTIONAL { ?p schema:about ?f; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?t. } OPTIONAL { ?f wdt:P166 ?a. ?a wdt:P31/wdt:P279*|wdt:P279*|wdt:P361 wd:Q19020. } } GROUP BY ?imdb`;
  const r = await pegar('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' }, body: 'query=' + encodeURIComponent(q) });
  return new Map(r.results.bindings.map(b => [b.imdb.value, { artigo: b.artigo?.value, premios: Number(b.premios.value) }]));
}

async function oscars({ imdb_id, titulos, ano }) {
  const [lista, wiki] = await Promise.all([baixarLista(), imdb_id ? naWikidata([imdb_id]) : new Map()]);
  return contar(lista, { titulos, ano }, wiki.get(imdb_id));
}

module.exports = { oscars, lerLista, contar, baixarLista, naWikidata };
