// Vitórias no Oscar (o TMDB não informa): lista de vencedores da Wikipédia em inglês, conferida com a Wikidata.
// A Wikimedia limita a 10 consultas por minuto, por IP, quem não informa contato; os IPs do GitHub são compartilhados.
const AGENTE = { 'User-Agent': 'LokoDaCobertaBot/1.0 (https://www.lokodacoberta.com.br/)' };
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
  for (let tentativa = 1; ; tentativa++) {
    const r = await fetch(url, { ...opcoes, headers: { ...AGENTE, ...opcoes.headers }, signal: AbortSignal.timeout(30000) });
    if (r.ok) return r.json();
    if (tentativa === 3 || (r.status !== 429 && r.status < 500)) throw new Error(`${new URL(url).host}: HTTP ${r.status}`);
    await new Promise(ok => setTimeout(ok, Math.min(Number(r.headers.get('retry-after')) || 5 * tentativa, 60) * 1000));
  }
}
const baixarLista = async () => lerLista((await pegar('https://en.wikipedia.org/w/api.php?action=parse&page=List_of_Academy_Award%E2%80%93winning_films&prop=text&format=json&formatversion=2&redirects=1')).parse.text);

// Map imdb_id -> { artigo, premios }
async function naWikidata(ids) {
  const q = `SELECT ?imdb (SAMPLE(?t) AS ?artigo) (COUNT(DISTINCT ?a) AS ?premios) WHERE { VALUES ?imdb { ${ids.map(i => `"${i}"`).join(' ')} } ?f wdt:P345 ?imdb.
    OPTIONAL { ?p schema:about ?f; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?t. } OPTIONAL { ?f wdt:P166 ?a. ?a wdt:P31/wdt:P279*|wdt:P279*|wdt:P361 wd:Q19020. } } GROUP BY ?imdb`;
  const r = await pegar('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' }, body: 'query=' + encodeURIComponent(q) });
  return new Map(r.results.bindings.map(b => [b.imdb.value, { artigo: b.artigo?.value, premios: Number(b.premios.value) }]));
}

// Preenche os filmes que estão com oscars null. Altera no lugar e devolve os avisos; o que não confirmar continua null.
async function completar(filmes, fontes) {
  const faltam = filmes.filter(f => f.oscars === null), avisos = [];
  if (!faltam.length) return avisos;
  try {
    const lista = await fontes.baixarLista();
    // Sem a Wikidata ainda dá para achar vencedores pela lista; só não dá para afirmar zero.
    const wiki = await fontes.naWikidata(faltam.map(f => f.imdb_id).filter(Boolean)).catch(e => { avisos.push(`Wikidata não respondeu (${e.message})`); return new Map(); });
    for (const f of faltam) {
      const en = await fontes.tmdb(`/movie/${f.tmdb_id}`, { language: 'en-US' });
      f.oscars = contar(lista, { titulos: [en.title, en.original_title], ano: f.year }, wiki.get(f.imdb_id));
    }
  } catch (e) { avisos.push(`Oscars não confirmados (${e.message})`); }
  return avisos;
}

module.exports = { completar, lerLista, contar, baixarLista, naWikidata, pegar };
