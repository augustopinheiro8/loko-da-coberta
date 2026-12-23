// Páginas de notícia: trailer, filtro da lista e busca. Sem isto, os links continuam funcionando.
import { player } from './comum.js';
const $ = s => document.querySelector(s);
$('#busca').onsubmit = e => { e.preventDefault(); const q = $('#busca input').value.trim(); if (q) location.href = '/#/busca/' + encodeURIComponent(q); };
const m = $('#menu'), x = m.querySelector('[aria-current]'); m.scrollLeft = x.offsetLeft - m.offsetLeft - 16;
const v = $('.video');
if (v) v.onclick = e => { e.preventDefault(); const d = document.createElement('div'); d.className = 'video'; d.innerHTML = player(v.dataset.yt, v.dataset.t); v.replaceWith(d); d.firstChild.focus(); };
document.querySelectorAll('.seg button').forEach((b, _, todos) => { b.onclick = () => {
  todos.forEach(o => o.setAttribute('aria-pressed', o === b));
  document.querySelectorAll('main [data-g]').forEach(a => { a.hidden = !!b.dataset.t && a.dataset.g !== b.dataset.t; });
}; });
