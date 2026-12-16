// Acesso às fontes externas: TMDB e o arquivo público de notas do IMDb.
const zlib = require('zlib');

const esperar = ms => new Promise(ok => setTimeout(ok, ms));

async function tmdb(caminho, params = {}) {
  if (!process.env.TMDB_TOKEN) throw new Error('TMDB_TOKEN não configurado (veja o .env)');
  const url = `https://api.themoviedb.org/3${caminho}?${new URLSearchParams(params)}`;
  for (let tentativa = 1; ; tentativa++) {
    let erro;
    let pausa = tentativa * 1000;
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${process.env.TMDB_TOKEN}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return await res.json();
      erro = new Error(`TMDB ${caminho}: HTTP ${res.status}`);
      if (res.status === 401) erro.message += ' (use o "Token de Leitura da API", não a chave curta)';
      if (res.status !== 429 && res.status < 500) erro.definitivo = true;
      pausa = Number(res.headers.get('retry-after')) * 1000 || pausa;
    } catch (e) {
      erro = e;
    }
    if (erro.definitivo || tentativa === 3) throw erro;
    await esperar(Math.min(pausa, 30000));
  }
}

// Map imdb_id -> { nota, votos }, só dos ids pedidos (o arquivo tem mais de 1 milhão).
async function notasImdb(ids) {
  const res = await fetch('https://datasets.imdbws.com/title.ratings.tsv.gz', { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`IMDb: HTTP ${res.status}`);
  const texto = zlib.gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
  if (!texto.startsWith('tconst\taverageRating\tnumVotes')) throw new Error('IMDb: formato do arquivo mudou');
  const notas = new Map();
  for (const linha of texto.split('\n')) {
    const [id, nota, votos] = linha.split('\t');
    if (ids.has(id)) notas.set(id, { nota: Number(nota), votos: Number(votos) });
  }
  return notas;
}

// Executa fn em todos os itens, no máximo `limite` por vez.
async function emParalelo(itens, limite, fn) {
  const fila = [...itens];
  await Promise.all(Array.from({ length: limite }, async () => {
    while (fila.length) await fn(fila.shift());
  }));
}

module.exports = { tmdb, notasImdb, emParalelo };
