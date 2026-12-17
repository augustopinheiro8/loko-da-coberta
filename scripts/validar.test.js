// Garante que o validador recusa dados quebrados. Uso: node scripts/validar.test.js
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const repo = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'validar-'));
const CASOS = {
  'sem mudança': [null, 0],
  'series.json null': [d => { d.series = null; }, 1],
  'categorias.json null': [d => { d.categorias = null; }, 1],
  'listas vazias': [d => { d.series = []; d.categorias.series = []; }, 1],
  'count errado': [d => { d.categorias.series[0].count++; }, 1],
  'streaming vazio': [d => { d.series[0].streaming = ''; }, 1],
  'streaming numérico': [d => { d.series[0].streaming = 5; }, 1],
  'synopsis null': [d => { d.filmes[0].synopsis = null; }, 1],
  'seasons texto': [d => { d.series[0].seasons = 'x'; }, 1],
  'episodes null com seasons': [d => { d.series[0].seasons = 1; d.series[0].episodes = null; }, 1],
  'duration null com year': [d => { d.filmes[0].year = 2000; d.filmes[0].duration = null; }, 1],
  'catLabel errado': [d => { d.filmes[0].catLabel = 'Outra'; }, 1],
  'HTML no título': [d => { d.filmes[0].title = '<b>x</b>'; }, 1],
  'situacao fora da lista': [d => { d.series[0].situacao = 'Acabou'; }, 1],
  'sem tmdb_id': [d => { delete d.filmes[0].tmdb_id; }, 1],
  'tmdb_id repetido': [d => { d.filmes[0].tmdb_id = d.filmes[1].tmdb_id = 5; }, 1],
  'tmdb_id igual em filme e série': [d => { d.filmes[0].tmdb_id = d.series[0].tmdb_id = 999999999; }, 0],
  'imdb_id inválido': [d => { d.filmes[0].imdb_id = '123'; }, 1],
  'trailer com endereço estranho': [d => { Object.values(d.midia)[0].yt = '"><script>'; }, 1],
  'pôster com endereço estranho': [d => { Object.values(d.midia)[0].p = 'https://x.com/a.jpg'; }, 1],
  'dica fora do catálogo': [d => { d.vitrine.dicas.movie = [1]; }, 1],
  'sem estreias': [d => { d.vitrine.estreias = null; }, 0],
  'imagem com acento inexistente': [d => { d.html += '"img/filmes/ação.webp"'; }, 1],
};

try {
  fs.cpSync(path.join(repo, 'img'), path.join(tmp, 'img'), { recursive: true });
  for (const p of ['css', 'js']) fs.cpSync(path.join(repo, p), path.join(tmp, p), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'data'));
  for (const [nome, [mudar, esperado]] of Object.entries(CASOS)) {
    const d = { html: fs.readFileSync(path.join(repo, 'index.html'), 'utf8') };
    for (const n of ['series', 'filmes', 'categorias', 'midia', 'vitrine']) {
      d[n] = JSON.parse(fs.readFileSync(path.join(repo, 'data', `${n}.json`), 'utf8'));
    }
    if (mudar) mudar(d);
    for (const n of ['series', 'filmes', 'categorias', 'midia', 'vitrine']) {
      fs.writeFileSync(path.join(tmp, 'data', `${n}.json`), JSON.stringify(d[n]));
    }
    fs.writeFileSync(path.join(tmp, 'index.html'), d.html);
    const r = spawnSync(process.execPath, [path.join(__dirname, 'validar.js'), tmp], { encoding: 'utf8' });
    const ok = r.status === esperado && !/at .*validar\.js/.test(r.stderr);
    console.log(ok ? 'ok   ' : 'FALHA', nome);
    if (!ok) process.exitCode = 1;
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
