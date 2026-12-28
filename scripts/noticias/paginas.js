// Gera noticias/index.html e uma página por notícia, com endereço próprio. Uso: node scripts/noticias/paginas.js [pasta do site]
const fs = require('fs');
const path = require('path');
const { img, esc, menu, FALA, creditos, GRUPOS, cartaoNoticia, zap } = require('../../js/comum.js');
const { ler, lerSeHouver } = require('../dados');
const { porExtenso } = require('./materia');

const SITE = 'https://www.lokodacoberta.com.br';
const raiz = path.join(__dirname, '..', '..');

function criarPaginas({ molde, noticias, obras, atualizado }) {
  const trocar = (h, de, para) => { if (!h.includes(de)) throw new Error(`index.html mudou, não achei: ${de}`); return h.replace(de, () => para); };
  const pagina = ({ titulo, descricao, endereco, imagem, extra, main }) => {
    let h = molde.replace(/(href|src)="(css|js|img)\//g, '$1="/$2/').replaceAll('href="#/', 'href="/#/');
    h = trocar(h, '<title>Loko da Coberta</title>', `<title>${esc(titulo)} | Loko da Coberta</title>\n<link rel="canonical" href="${SITE}${endereco}">`);
    h = h.replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, (_, a) => a + esc(descricao));
    h = trocar(h, 'property="og:title" content="Loko da Coberta"', `property="og:title" content="${esc(titulo)}"`);
    h = trocar(h, `property="og:url" content="${SITE}/"`, `property="og:url" content="${SITE}${endereco}"`);
    if (imagem) { h = trocar(h, `${SITE}/img/logo.webp`, imagem); h = trocar(h, 'property="og:type" content="website"', 'property="og:type" content="article"'); }
    h = trocar(h, '/js/site.js', '/js/noticias.js');
    h = trocar(h, '<header class="topo">', '<header class="topo interna">');
    h = trocar(h, 'aria-label="Principal"></nav>', `aria-label="Principal">${menu('noticias', '/')}</nav>`);
    h = trocar(h, '<div id="abre"></div>', `<div id="abre"><div class="faixa"><div class="com"><h1>${esc(titulo)}</h1></div><p>${extra}</p></div></div>`);
    h = trocar(h, '<main id="main"></main>', `<main id="main">${main}</main>`);
    h = trocar(h, '<div id="cred"></div>', `<div id="cred">${creditos(atualizado)}</div>`);
    return h.replace(/<noscript>.*?<\/noscript>\n?/, '');
  };
  const cab = t => `<div class="cab"><h2>${t}</h2></div>`;
  const pecas = {};

  const grupos = Object.keys(GRUPOS).filter(g => noticias.some(n => n.grupo === g)), [capa, ...resto] = noticias;
  pecas['index.html'] = pagina({
    titulo: 'Notícias', descricao: 'Trailers, estreias, renovações e premiações de filmes, séries e animes.', endereco: '/noticias/', extra: 'Filmes, séries, animes e premiações',
    main: !capa ? '<div class="container vazio"><p>Ainda não há notícias por aqui.</p><a class="bt" href="/">Voltar ao início</a></div>'
      : `<div class="container noticias">${grupos.length < 2 ? '<div class="filtros"></div>' : `<div class="filtros"><div class="seg" role="group" aria-label="Assunto"><button data-t="" aria-pressed="true">Tudo</button>${grupos.map(g => `<button data-t="${g}" aria-pressed="false">${GRUPOS[g]}</button>`).join('')}</div></div>`}
<article class="lead" data-g="${capa.grupo}"><img src="${img(capa.b, 1280)}" alt="" fetchpriority="high" width="1280" height="720"><div><h2><a href="/noticias/${capa.slug}/">${esc(capa.titulo)}</a></h2><p>${esc(capa.linha || capa.texto[0])}</p><p class="fatos"><b>${GRUPOS[capa.grupo]}</b><span>${porExtenso(capa.dia)}</span></p></div></article>
<div class="oito">${resto.map(cartaoNoticia).join('')}</div></div>`,
  });

  for (const n of noticias) {
    const o = n.chave && obras.get(n.chave), outras = noticias.filter(x => x !== n).slice(0, 4);
    const quadro = n.yt ? `<a class="video" href="https://www.youtube.com/watch?v=${n.yt}" data-yt="${n.yt}" data-t="${esc(n.nome)}"><img src="${img(n.b, 1280)}" alt="Cena de ${esc(n.nome)}" fetchpriority="high" width="1280" height="720"><span class="tr"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 1v10l9-5z" fill="currentColor"/></svg>Ver o trailer${FALA[n.fala] ? ' ' + FALA[n.fala] : ''}</span></a>`
      : `<div class="video"><img src="${img(n.b, 1280)}" alt="" fetchpriority="high" width="1280" height="720"></div>`;
    const lista = (n.lista || []).map(([c, q]) => [c, q, obras.get(c)]).filter(([, , x]) => x);
    pecas[`${n.slug}/index.html`] = pagina({
      titulo: n.titulo, descricao: n.linha || n.texto.join(' '), endereco: `/noticias/${n.slug}/`, imagem: img(n.b, 1280), extra: `${GRUPOS[n.grupo]}, ${porExtenso(n.dia)}`,
      main: `<article class="container materia${n.p ? '' : ' larga'}"><div>${quadro}<div class="corpo">${n.texto.map(t => `<p>${esc(t)}</p>`).join('')}${n.sin ? `<h2>Do que se trata</h2><p>${esc(n.sin)}</p>` : ''}
${zap(n.titulo, `${SITE}/noticias/${n.slug}/`)}
<p class="origem">Fontes: ${n.fontes.map(([s, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(s)}</a>`).join(', ')}${n.lista ? '' : n.tipo === 'estreia' ? '. Dados conferidos no TMDB' : '. Manchetes reunidas pelo <a href="https://www.gdeltproject.org" target="_blank" rel="noopener">GDELT</a>, dados conferidos no TMDB'}.</p></div></div>
${n.p ? `<aside><img src="${img(n.p, 342)}" alt="${n.chave ? 'Pôster' : 'Foto'} de ${esc(n.nome)}" width="342" height="513"><p class="nome">${esc(n.nome)}</p>${n.detalhe ? `<p>${esc(n.detalhe)}</p>` : ''}${o ? `<p>${o.streaming ? `Onde assistir: ${esc(o.streaming)}` : 'Streaming não confirmado'}</p><a class="bt" href="/#/titulo/${n.chave}">Ver a ficha no Loko</a>` : ''}</aside>` : ''}</article>
${lista.length ? `<section class="container">${cab(n.tipo === 'homenagem' ? 'Os filmes no Loko' : 'Os indicados')}<div class="parede">${lista.map(([c, q, x]) => `<article><a href="/#/titulo/${c}"><img src="${img(x.p, 342)}" alt="Pôster de ${esc(x.title)}" loading="lazy" width="342" height="513"><h3>${esc(x.title)}</h3></a><p class="li"><b>${typeof q === 'string' ? q : `${q} ${q > 1 ? 'indicações' : 'indicação'}`}</b><span>${esc(x.streaming || 'Não confirmado')}</span></p></article>`).join('')}</div></section>` : ''}
${outras.length ? `<div class="preto"><section class="container">${cab('Outras notícias')}<div class="oito">${outras.map(cartaoNoticia).join('')}</div><p class="todas"><a href="/noticias/">Ver todas as notícias</a></p></section></div>` : ''}`,
    });
  }
  return pecas;
}

function main() {
  const saida = path.join(process.argv[2] || raiz, 'noticias'), midia = ler('midia');
  const obras = new Map(['filmes', 'series'].flatMap(l => ler(l).map(o => { const c = `${l === 'filmes' ? 'movie' : 'tv'}/${o.tmdb_id}`; return [c, { ...o, p: midia[c]?.p }]; })));
  const pecas = criarPaginas({ molde: fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').replace(/\r\n/g, '\n'), noticias: lerSeHouver('noticias', []), obras, atualizado: ler('robo').atualizado_em });
  for (const [arquivo, html] of Object.entries(pecas)) {
    fs.mkdirSync(path.dirname(path.join(saida, arquivo)), { recursive: true });
    fs.writeFileSync(path.join(saida, arquivo), html);
  }
  console.log(`${Object.keys(pecas).length} páginas de notícia`);
}
if (require.main === module) main();
module.exports = { criarPaginas };
