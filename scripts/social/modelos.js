// Modelos dos cards do Instagram: cada função devolve o HTML de um slide.
// Todo texto vem de data/ ou de frases fixas daqui; nada é inventado.
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'social', 'modelos.css'), 'utf8');
const FONTES = 'https://fonts.googleapis.com/css2?family=Besley:wght@600;800&family=Public+Sans:wght@400;600;700&display=swap';
const MARCA = '<p class="marca">@lokodacoberta8</p>';
const COM_NA = ['Netflix', 'HBO Max', 'Crunchyroll', 'Apple TV+'];

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const nota = r => r.toFixed(1).replace('.', ',');
const oscarTexto = n => n > 0 ? `Vencedor de ${n} ${n > 1 ? 'Oscars' : 'Oscar'}` : '';
// 'em' -> na/no; 'de' -> da/do
const artigo = (plat, prep = 'em') => (prep === 'de' ? 'd' : 'n') + (COM_NA.includes(plat) ? 'a' : 'o');
const dataCurta = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const foto = src => `<img class="foto" src="${esc(src)}" alt="">`;

const onde = (plat, logo) => `<div class="onde">${logo ? `<img src="${esc(logo)}" alt="">` : ''}<span>${esc(plat)}</span></div>`;
const selos = (obra, logo) => {
  const o = oscarTexto(obra.oscars);
  return `<div class="rodape"><div class="selo"><span class="imdb">IMDb</span><b>${nota(obra.rating)}</b></div>${onde(obra.streaming, logo)}${o ? `<div class="oscar"><span>Vencedor de</span> ${o.slice('Vencedor de '.length)}</div>` : ''}</div>`;
};
const meta = (obra, tipo) => tipo === 'tv'
  ? `${obra.seasons} ${obra.seasons > 1 ? 'temporadas' : 'temporada'}`
  : `${obra.year}, ${obra.duration} min`;

function capaLista({ titulo, minimo, plat, logo, imagem, tipoLabel }) {
  return `<section class="ab feed capa">${foto(imagem)}<div class="txt"><p class="tipo">${esc(tipoLabel)}</p>
<h1>${esc(titulo).replace(/\//g, '/<wbr>')}</h1>
<div class="rodape">${minimo ? `<div class="selo"><span class="imdb">IMDb</span><b>${nota(minimo)}+</b></div>` : ''}${plat ? onde(plat, logo) : ''}</div>
<p class="arraste">Arraste para ver</p></div>${MARCA}</section>`;
}

function itemObra({ obra, numero, imagem, logo, tipo }) {
  return `<section class="ab feed item">${foto(imagem)}<div class="txt">${numero ? `<p class="num">${numero}</p>` : ''}<h2>${esc(obra.title)}</h2>
<p class="meta">${meta(obra, tipo)}</p><p class="sin">${esc(obra.synopsis)}</p>${selos(obra, logo)}</div>${MARCA}</section>`;
}

function storyObra({ obra, imagem, logo, tipo, rotulo }) {
  return `<section class="ab story">${foto(imagem)}<div class="txt"><p class="tipo">${esc(rotulo)}</p><h2>${esc(obra.title)}</h2>
<p class="meta">${meta(obra, tipo)}</p>${selos(obra, logo)}<p class="site">Mais dicas em lokodacoberta.com.br</p></div>${MARCA}</section>`;
}

function capaEstreias({ de, ate, imagem }) {
  return capaLista({ titulo: `Estreias de ${dataCurta(de)} a ${dataCurta(ate)}`, minimo: null, plat: null, logo: null, imagem, tipoLabel: 'Estreias da semana' });
}

function itemEstreia({ e, imagem }) {
  const extra = e.temp ? `${e.temp}ª temporada` : e.dur ? `${e.dur} min` : '';
  return `<section class="ab feed item">${foto(imagem)}<div class="txt"><p class="tipo">Estreia ${dataCurta(e.data)}</p><h2>${esc(e.t)}</h2>
<p class="meta">${esc(e.onde)}${extra ? `, ${extra}` : ''}</p><p class="sin">${esc(e.sin)}</p></div>${MARCA}</section>`;
}

function storyEstreias({ itens, imagem }) {
  const li = itens.slice(0, 3).map(e => `<li>${esc(e.t)}<small>${dataCurta(e.data)}, ${esc(e.onde)}</small></li>`).join('');
  return `<section class="ab story">${foto(imagem)}<div class="txt"><p class="tipo">Estreias da semana</p><ul class="lista-estreias">${li}</ul>
<p class="site">Mais dicas em lokodacoberta.com.br</p></div>${MARCA}</section>`;
}

function storyTroca({ obra, de, para, logoPara, imagem }) {
  return `<section class="ab story">${foto(imagem)}<div class="txt"><p class="tipo">Mudou de casa</p><h2>${esc(obra.title)}</h2>
<p class="frase">Saiu ${artigo(de, 'de')} ${esc(de)}. Agora está ${artigo(para)} ${esc(para)}.</p>${onde(para, logoPara)}
<p class="site">Mais dicas em lokodacoberta.com.br</p></div>${MARCA}</section>`;
}

function storyEmbate({ lados }) {
  const [a, b] = lados.map(({ obra, tipo, imagem, logo }) => `${foto(imagem)}<div class="txt"><h2>${esc(obra.title)}</h2>
<p class="meta">${tipo === 'tv' ? 'Série' : 'Filme'}, ${meta(obra, tipo)}</p>${selos(obra, logo)}</div>`);
  return `<section class="ab story embate">${a}<p class="pergunta">Qual você assiste primeiro?</p>${b}${MARCA}</section>`;
}

function fechamento() {
  return `<section class="ab feed fecho"><div class="txt"><h1>Mais dicas em<br>lokodacoberta.com.br</h1>
<p class="arraste">Salve para ver depois</p></div>${MARCA}</section>`;
}

function pagina(secao, largura, altura) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><link href="${FONTES}" rel="stylesheet">
<style>${CSS}
body { width:${largura}px; height:${altura}px; }</style></head><body>${secao}</body></html>`;
}

const SLIDES = { capaLista, itemObra, storyObra, capaEstreias, itemEstreia, storyEstreias, storyTroca, storyEmbate, fechamento };
module.exports = { nota, oscarTexto, artigo, pagina, SLIDES, ...SLIDES };
