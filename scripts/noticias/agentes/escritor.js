// Agentes 3 e 4: escreve, e dois leitores separados conferem fatos e fluidez.
const fs = require('fs'), path = require('path'), { ia, t, obj, lista } = require('./ia');
const ler = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const [redacao, conferir, leitura] = ['escrever.md', 'conferencia.md', 'leitura.md'].map(f => `${ler(f)}\n\n${ler('loko.md')}`); // os três sabem quem é o Loko
const dados = f => JSON.parse(fs.readFileSync(path.join(__dirname, '../../../data', `${f}.json`), 'utf8'));
const M = obj({ ideia: t, titulo: t, linha_fina: t, paragrafos: lista(t), roteiro: obj({ gancho: t, cenas: lista(obj({ fala: t, tela: t })), veredito: t, pergunta: t }) });
const problemas = lista(obj({ trecho: t, tipo: t, motivo: t }));
const palavras = s => s.split(/\s+/).filter(Boolean).length;
const falado = r => [r.gancho, ...r.cenas.map(c => c.fala), r.veredito, r.pergunta].join(' ');
function medidas(m) {
  const p = [], n = palavras(m.paragrafos.join(' ')), f = palavras(falado(m.roteiro)), x = (trecho, motivo) => p.push({ trecho, tipo: 'medida', motivo });
  if (n < 110 || n > 360) x('matéria', `tem ${n} palavras; o certo é de 200 a 300, ou de 120 a 200 na notícia pequena`);
  if (f < 115 || f > 190) x('roteiro', `tem ${f} palavras faladas; o certo é de 130 a 170`);
  if (m.titulo.length > 80) x(m.titulo, 'título passa de 80 letras');
  if (m.paragrafos.length < 3 || m.paragrafos.length > 6) x('paragrafos', 'o certo é de 4 a 6');
  return p;
}
// Ele viu quase todo o catálogo. De 2026, só o que confirmou; sem ano, fica fora
const VISTAS_2026 = [1003596, 969681, 687163, 1457866], LARGOU = [76331, 66732] /* Succession e Stranger Things: o que ele viu está em loko.md */;
function vistas(texto, catalogo, midia) {
  const limpo = texto.replace(/\[F\d+\]/g, ''); // a etiqueta [F1] não é o filme “F1”
  const fim = '(?![\\p{L}\\p{N}])', achou = x => new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${fim}`, 'u').test(limpo);
  return catalogo.filter(o => !LARGOU.includes(o.tmdb_id) && (midia[o.chave]?.ano < 2026 || VISTAS_2026.includes(o.tmdb_id)) && achou(o.title)).map(o => o.title);
}
async function escrever(nome, fatos, hoje) {
  const base = ['filmes', 'series'].flatMap(l => dados(l).map(o => ({ ...o, chave: `${l === 'filmes' ? 'movie' : 'tv'}/${o.tmdb_id}` })));
  const viu = vistas(fatos, base, dados('midia')), texto = viu.length ? `${fatos}\n\nJÁ VIU: ${viu.join('; ')}` : fatos;
  const t0 = Date.now(), voltas = [], partes = [], pedido = `Hoje é ${hoje}. Escreva a matéria e o roteiro sobre ${nome}.\n\nFATOS\n${texto}`; let custo = 0, m;
  for (let v = 1; v <= 4; v++) {
    if (v === 4 && voltas[2].fatos.length > 2) break;
    const u = voltas.at(-1);
    const w = await ia(redacao, v === 1 ? pedido : `${pedido}\n\nSUA VERSÃO ANTERIOR\n${JSON.stringify(m)}\n\n${v < 3 ? 'PROBLEMAS APONTADOS: resolva todos; pode reescrever o parágrafo inteiro para a leitura correr, sem mexer no que está bom' : 'PROBLEMAS APONTADOS: mude só estes trechos, na matéria e no roteiro, e devolva o resto idêntico'}\n${JSON.stringify(v < 3 ? [...u.fatos, ...u.leitura] : u.fatos)}`, M, { esforco: v === 1 ? 'medium' : 'low' });
    m = w.saida; const { ideia, ...publica } = m;
    const [k, l] = await Promise.all([
      ia(conferir, `Hoje é ${hoje}.\n\nFATOS\n${texto}\n\nTEXTO\n${JSON.stringify(publica, null, 1)}`, obj({ afirmacoes: lista(obj({ trecho: t, prova: t })), problemas }), { esforco: 'medium' }),
      v > 1 && u.nota >= 4 ? { saida: { problemas: [], nota: u.nota }, custo: 0 } : ia(leitura, JSON.stringify(publica, null, 1), obj({ problemas, nota: { type: 'integer' } }), { esforco: 'low' })]);
    partes.push([w.custo, k.custo, l.custo].map(x => +x.toFixed(3))); custo += w.custo + k.custo + l.custo;
    voltas.push({ fatos: [...medidas(m), ...k.saida.problemas], leitura: l.saida.problemas, nota: l.saida.nota, m });
    if (!voltas.at(-1).fatos.length && (v > 1 || l.saida.problemas.length < 2)) break;
  }
  return { aprovada: !voltas.at(-1).fatos.length && voltas.at(-1).nota >= 4, m, voltas, partes, custo, seg: Math.round((Date.now() - t0) / 1000), palavras: palavras(m.paragrafos.join(' ')) };
}
module.exports = { escrever, vistas };
