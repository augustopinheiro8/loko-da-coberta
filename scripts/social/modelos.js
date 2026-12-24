// Modelos dos cards do Instagram: cada função devolve o HTML de um slide.
// Todo texto vem de data/ ou de frases fixas daqui; nada é inventado.
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'social', 'modelos.css'), 'utf8');
const FONTES = 'https://fonts.googleapis.com/css2?family=Besley:wght@600;800&family=Public+Sans:wght@400;600;700&display=swap';
const COM_NA = ['Netflix', 'HBO Max', 'Crunchyroll', 'Apple TV+'];
const ROTULO = { 'Sony One': 'Sony One, no Prime Video' }; // canal pago dentro do Prime Video

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const nota = r => r.toFixed(1).replace('.', ',');
const oscarTexto = n => n > 0 ? `Vencedor de ${n} ${n > 1 ? 'Oscars' : 'Oscar'}` : '';
// 'em' -> na/no; 'de' -> da/do
const artigo = (plat, prep = 'em') => (prep === 'de' ? 'd' : 'n') + (COM_NA.includes(plat) ? 'a' : 'o');
const dataCurta = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const foto = src => `<img class="foto" src="${esc(src)}" alt="">`;

const onde = (plat, logo) => `<div class="onde">${logo ? `<img src="${esc(logo)}" alt="">` : ''}<span>${esc(ROTULO[plat] || plat)}</span></div>`;
const selos = (obra, logo) => {
  const o = oscarTexto(obra.oscars);
  return `<div class="rodape"><div class="selo"><span class="imdb">IMDb</span><b>${nota(obra.rating)}</b></div>${onde(obra.streaming, logo)}${o ? `<div class="oscar"><span>Vencedor de</span> ${o.slice('Vencedor de '.length)}</div>` : ''}</div>`;
};
const meta = (obra, tipo) => tipo === 'tv'
  ? `${obra.seasons} ${obra.seasons > 1 ? 'temporadas' : 'temporada'}`
  : `${obra.year}, ${obra.duration} min`;

function capaLista({ titulo, minimo, plat, logo, imagem, tipoLabel }) {
  return `<section class="ab feed capa">${foto(imagem)}<div class="txt"><p class="tipo">${esc(tipoLabel)}</p>
<h1>${esc(titulo).replace(/\//g, '/<wbr>').replace('”? ', '”?<br>')}</h1>
<div class="rodape">${minimo ? `<div class="selo"><span class="imdb">IMDb</span><b>${nota(minimo)}+</b></div>` : ''}${plat ? onde(plat, logo) : ''}</div>
<p class="arraste">Arraste para ver</p></div></section>`;
}

function itemObra({ obra, numero, rotulo, imagem, logo, tipo }) {
  return `<section class="ab feed item">${foto(imagem)}<div class="txt">${numero ? `<p class="num">${numero}</p>` : ''}${rotulo ? `<p class="tipo">${esc(rotulo)}</p>` : ''}<h2>${esc(obra.title)}</h2>
<p class="meta">${meta(obra, tipo)}</p><p class="sin">${esc(obra.synopsis)}</p>${selos(obra, logo)}</div></section>`;
}

function itemVisto({ x, numero, imagem }) {
  const milhoes = (x.v / 1e6).toFixed(1).replace('.', ',');
  return `<section class="ab feed item">${foto(imagem)}<div class="txt"><p class="num">${numero}</p><h2>${esc(x.t)}</h2>
<p class="meta">${x.temp ? `${x.temp}ª temporada` : x.ano}</p><p class="sin">${esc(x.sin)}</p>
<div class="rodape"><div class="visto"><b>${milhoes} milhões</b><span>de visualizações nos primeiros 91 dias</span></div></div></div></section>`;
}

// Notícia: um card só, com o fato no título e a data ou o complemento embaixo
function noticia({ titulo, detalhe, rotulo, imagem, plat, logo, retrato }) {
  return `<section class="ab feed noticia${retrato ? ' retrato' : ''}">${foto(imagem)}<div class="txt"><p class="tipo">${esc(rotulo)}</p><h1>${esc(titulo).replace(/“(\S{1,3}) /g, '“$1\u00a0')}</h1>
${detalhe ? `<p class="frase">${esc(detalhe)}</p>` : ''}${plat ? onde(plat, logo) : ''}</div></section>`;
}

// Miolo do carrossel de notícia: foto, assunto e um parágrafo
function itemNoticia({ rotulo, titulo, texto, imagem }) {
  return `<section class="ab feed item">${foto(imagem)}<div class="txt"><p class="tipo">${esc(rotulo)}</p><h2>${esc(titulo)}</h2><p class="sin">${esc(texto)}</p></div></section>`;
}

// Quem você já conhece: a pessoa e os cartazes de até dois trabalhos famosos
function itemConhecido({ nome, texto, foto, posteres }) {
  return `<section class="ab feed item conhecido"><div class="foto"><img src="${esc(foto)}" alt=""><div>${posteres.map(p => `<img src="${esc(p)}" alt="">`).join('')}</div></div><div class="txt"><p class="tipo">De onde você conhece</p><h2>${esc(nome)}</h2><p class="sin">${esc(texto)}</p></div></section>`;
}

// A barra de resposta do Instagram cobre a base do story: ali só vai imagem, nunca texto
const abreStory = base => `<section class="ab story${base ? ' cheio' : ''}">`;
const pe = base => base ? `<img class="pe" src="${esc(base)}" alt="">` : '';

function storyObra({ obra, imagem, logo, tipo, rotulo, base, semSinopse }) {
  return `${abreStory(base)}${foto(imagem)}<div class="txt"><p class="tipo">${esc(rotulo)}</p><h2>${esc(obra.title)}</h2>
<p class="meta">${meta(obra, tipo)}</p>${base && !semSinopse ? `<p class="sin">${esc(obra.synopsis)}</p>` : ''}${selos(obra, logo)}<p class="site">Mais dicas em lokodacoberta.com.br</p></div>${pe(base)}</section>`;
}

function capaEstreias({ de, ate, imagem }) {
  return capaLista({ titulo: `Estreias de ${dataCurta(de)} a ${dataCurta(ate)}`, minimo: null, plat: null, logo: null, imagem, tipoLabel: 'Estreias da semana' });
}

function itemEstreia({ e, imagem }) {
  const extra = e.temp ? `${e.temp}ª temporada` : e.dur ? `${e.dur} min` : '';
  return `<section class="ab feed item">${foto(imagem)}<div class="txt"><p class="tipo">Estreia ${dataCurta(e.data)}</p><h2>${esc(e.t)}</h2>
<p class="meta">${esc(e.onde)}${extra ? `, ${extra}` : ''}</p><p class="sin">${esc(e.sin)}</p></div></section>`;
}

// Último slide: as estreias que não ganharam slide próprio
function restoEstreias({ itens }) {
  return `<section class="ab feed resto"><div class="txt"><p class="tipo">Também estreiam</p><ul class="lista-estreias">${itens.map(e => `<li>${esc(e.t)}<small>${dataCurta(e.data)}, ${esc(e.onde)}${e.temp > 1 ? `, ${e.temp}ª temporada` : ''}</small></li>`).join('')}</ul>
<p class="site">Mais dicas em lokodacoberta.com.br</p></div></section>`;
}

function storyEstreias({ itens, imagem, base }) {
  const li = itens.slice(0, 3).map(e => `<li>${esc(e.t)}<small>${dataCurta(e.data)}, ${esc(e.onde)}</small></li>`).join('');
  return `${abreStory(base)}${foto(imagem)}<div class="txt"><p class="tipo">Estreias da semana</p><ul class="lista-estreias">${li}</ul>
<p class="site">Mais dicas em lokodacoberta.com.br</p></div>${pe(base)}</section>`;
}

function storyTroca({ obra, de, para, logoPara, imagem, base }) {
  return `${abreStory(base)}${foto(imagem)}<div class="txt"><p class="tipo">Mudou de casa</p><h2>${esc(obra.title)}</h2>
<p class="frase">Saiu ${artigo(de, 'de')} ${esc(de)}. Agora está ${artigo(para)} ${esc(para)}.</p>${onde(para, logoPara)}
<p class="site">Mais dicas em lokodacoberta.com.br</p></div>${pe(base)}</section>`;
}

function storyEmbate({ lados }) {
  const [a, b] = lados.map(({ obra, tipo, logo }) => `<div class="txt"><h2>${esc(obra.title)}</h2>
<p class="meta">${tipo === 'tv' ? 'Série' : 'Filme'}, ${meta(obra, tipo)}</p>${selos(obra, logo)}</div>`);
  return `<section class="ab story embate">${foto(lados[0].imagem)}${a}<p class="pergunta">Qual você assiste primeiro?</p>${b}${pe(lados[1].imagem)}</section>`;
}

function fechamento() {
  return `<section class="ab feed fecho"><div class="txt"><h1>Mais dicas em<br>lokodacoberta.com.br</h1>
<p class="arraste">Salve para ver depois</p></div></section>`;
}

// Embate de personagens: fotos e textos vêm de social/temas.json, aprovados um a um
const corte = f => `<img src="${esc(f.src)}" alt="" style="object-position:${esc(f.pos)};transform-origin:${esc(f.pos)};transform:scale(${Number(f.zoom)})">`;

function capaPersonagens({ pergunta, personagens }) {
  const cel = personagens.map(p => `<figure><div>${corte(p.foto)}</div><figcaption><b>${esc(p.nome)}</b>${esc(p.titulo)}</figcaption></figure>`).join('');
  return `<section class="ab feed elenco"><div class="grade">${cel}</div><div class="txt"><p class="tipo">Embate</p><h1>${esc(pergunta)}</h1>
<p class="arraste">Arraste e escolha</p></div></section>`;
}

function itemPersonagem({ obra, numero, nome, textos, foto, logo }) {
  return `<section class="ab feed item personagem"><div class="foto">${corte(foto)}</div><div class="txt"><p class="num">${numero}</p><h2>${esc(nome)}</h2>
<p class="meta">${esc(obra.title)}</p>${textos.map(([r, t]) => `<p class="ficha"><b>${esc(r)}:</b> ${esc(t)}</p>`).join('')}${selos(obra, logo)}</div></section>`;
}

// Coleção: quatro cenas com o retrato oficial da pessoa no centro
function capaColecao({ titulo, pessoa, imagens }) {
  return `<section class="ab feed colecao"><div class="quadro">${imagens.map(i => `<img src="${esc(i)}" alt="">`).join('')}<img class="retrato" src="${esc(pessoa)}" alt=""></div>
<div class="txt"><p class="tipo">Coleção</p><h1>${esc(titulo)}</h1><p class="arraste">Arraste para ver</p></div></section>`;
}

function fechoPersonagens({ final, pedido = 'Comente o número de quem você escolheu' }) {
  return `<section class="ab feed fecho"><div class="txt"><h1>${esc(final)}</h1><p class="arraste">${esc(pedido)}</p>
<p class="site">Mais dicas em lokodacoberta.com.br</p></div></section>`;
}

function pagina(secao, largura, altura) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><link href="${FONTES}" rel="stylesheet">
<style>${CSS}
body { width:${largura}px; height:${altura}px; }</style></head><body>${secao}</body></html>`;
}

const SLIDES = { capaLista, itemObra, storyObra, capaEstreias, itemEstreia, restoEstreias, storyEstreias, storyTroca, storyEmbate, fechamento, capaPersonagens, itemPersonagem, fechoPersonagens, capaColecao, itemVisto, noticia, itemNoticia, itemConhecido };
module.exports = { nota, oscarTexto, artigo, pagina, SLIDES, ...SLIDES };
