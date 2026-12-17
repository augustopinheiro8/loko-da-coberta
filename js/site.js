// Site do Loko da Coberta. Módulo único, sem dependências.
const $ = s => document.querySelector(s);
const img = (p, w) => `https://image.tmdb.org/t/p/w${w}${p}`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Dados do repositório. series, filmes e categorias são obrigatórios; sem o resto o site abre, só que mais simples.
async function carregar() {
  const ler = async nome => {
    const r = await fetch(`data/${nome}.json`, { cache: 'no-cache' }); // sempre confirma se há versão nova
    if (!r.ok) throw new Error(`${nome}.json: HTTP ${r.status}`);
    return r.json();
  };
  const opcional = nome => ler(nome).catch(e => { console.warn(e.message); return {}; });
  const [series, filmes, cat, midia, vitrine, robo] = await Promise.all([ler('series'), ler('filmes'), ler('categorias'), opcional('midia'), opcional('vitrine'), opcional('robo')]);
  const obra = tipo => o => {
    const m = midia[`${tipo}/${o.tmdb_id}`] || {};
    return { id: o.tmdb_id, tipo, t: o.title, nota: o.rating, cat: o.cat, catL: o.catLabel, sin: o.synopsis, st: o.streaming, ano: o.year ?? m.ano, dur: o.duration, temp: o.seasons, ep: o.episodes, sit: o.situacao, osc: o.oscars, p: m.p, b: m.b, yt: m.yt, fala: m.fala };
  };
  // Estreia vencida não aparece: se o robô parar, a seção some em vez de mentir.
  const e = vitrine.estreias, ok = e && Date.now() < Date.parse(e.ate + 'T00:00-03:00') + 3 * 864e5;
  const est = tipo => ok ? e[tipo].map(x => ({ ...x, tipo, estreia: 1 })) : [];
  return { obras: [...series.map(obra('tv')), ...filmes.map(obra('movie'))], cat, logos: vitrine.logos || {}, dicas: vitrine.dicas, estreias: [...est('movie'), ...est('tv')], atualizado: robo.atualizado_em };
}
const D = await carregar().catch(e => {
  $('#main').innerHTML = '<div class="container vazio" role="alert"><p>Não foi possível carregar o catálogo agora.</p><button class="bt" onclick="location.reload()">Tentar de novo</button></div>';
  throw e;
});

const GRAFIA = { Comedia: 'Comédia', Suspence: 'Suspense', 'Suspence/Mistério': 'Suspense/Mistério', 'Comedia Dramatica': 'Comédia dramática', Politica: 'Política', 'MiniSéries': 'Minisséries' };
const gr = s => GRAFIA[s] || s;
const nota = n => n == null ? 'Sem nota' : n.toFixed(1).replace('.', ',');
const SAIU = 'Saiu do catálogo dos streamings'; // texto que o robô grava
const onde = o => o.st || 'Streaming não confirmado';
const tempo = o => o.tipo === 'tv' ? `${o.temp} ${o.temp === 1 ? 'temporada' : 'temporadas'}` : o.dur ? `${Math.floor(o.dur / 60)}h${String(o.dur % 60).padStart(2, '0')}` : '';
const dia = d => new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric' }).replace('-feira', '');
const obra = (tipo, id) => D.obras.find(o => o.tipo === tipo && o.id === id);
const dicas = { movie: [], tv: [] };
for (const t of ['movie', 'tv']) dicas[t] = (D.dicas?.[t] || []).map(i => obra(t, i)).filter(Boolean);
const lancou = e => e.onde === 'Cinema' ? 'Nos cinemas' : e.onde === 'Digital' ? 'Para ver em casa' : e.onde;
const capa = (o, w = 342, extra = 'loading="lazy"') => !o.p ? `<span class="sempo">${esc(o.t)}</span>` : `<img src="${img(o.p, w)}" alt="Pôster de ${esc(o.t)}" width="342" height="513" ${extra}>`;
const servicos = Object.entries(D.obras.reduce((c, o) => (o.st && D.logos[o.st] && (c[o.st] = (c[o.st] || 0) + 1), c), {})).sort((a, b) => b[1] - a[1]);
const logo = s => `<img src="${img(D.logos[s], 92)}" alt="" width="46" height="46">`;
const creditos = `<p class="cred">Site sem fins lucrativos. Filmes e séries mudam de catálogo. Vale confirmar no aplicativo antes de assistir. Onde assistir: dados da <a href="https://www.justwatch.com/br" target="_blank" rel="noopener">JustWatch</a>, via <a href="https://www.themoviedb.org" target="_blank" rel="noopener"><img src="img/tmdb.svg" alt="TMDB" width="33" height="14"></a>. This product uses the TMDB API but is not endorsed or certified by TMDB. Notas: Information courtesy of <a href="https://www.imdb.com" target="_blank" rel="noopener">IMDb</a>. Used with permission.${D.atualizado ? ` Atualizado em ${D.atualizado.split('-').reverse().join('/')}.` : ''}</p>`;
// Trailer: nada do YouTube carrega antes do clique.
// Nas vitrines só entra trailer em português; 'todos' libera o original (página do título).
const FALA = { dub: 'dublado', leg: 'legendado', pt: '', orig: 'original, sem legenda' };
const trailer = (o, todos) => { const t = [o.yt, o.fala]; return o.yt && (todos || o.fala !== 'orig') ? `<button class="tr" data-yt="${t[0]}" data-fala="${FALA[t[1]]}" data-t="${esc(o.t)}" aria-label="Ver o trailer de ${esc(o.t)}"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 1v10l9-5z" fill="currentColor"/></svg>Trailer${todos && FALA[t[1]] ? ' ' + FALA[t[1]] : ''}</button>` : ''; };
document.body.insertAdjacentHTML('beforeend', '<dialog id="tv" aria-labelledby="tvt"><div class="tvc"><p id="tvt"></p><button id="tvx">Fechar</button></div><div id="tvv"></div></dialog>');
$('#tvx').onclick = () => $('#tv').close();
$('#tv').onclose = () => { $('#tvv').innerHTML = ''; };
$('#tv').onclick = e => { if (e.target === $('#tv')) $('#tv').close(); };
document.addEventListener('click', e => {
  const b = e.target.closest('.tr'); if (!b) return;
  $('#tvt').textContent = b.dataset.t + (b.dataset.fala ? `, trailer ${b.dataset.fala}` : '');
  $('#tvv').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&rel=0&hl=pt-BR&cc_lang_pref=pt&cc_load_policy=1" title="Trailer de ${esc(b.dataset.t)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  $('#tv').showModal();
});

// Telas. Rotas em #/..., filtros guardados no endereço.
const TIPO = { movie: 'Filme', tv: 'Série' }, abre = $('#abre'), main = $('#main'), topo = $('.topo');
const rota = (...p) => '#/' + p.map(encodeURIComponent).join('/');
const url = o => rota(o.estreia ? 'estreia' : 'titulo', o.tipo, o.id);
const conta = (n, um, dois) => `${n} ${n === 1 ? um : dois}`;
const nome = (tipo, n) => tipo === 'tv' ? conta(n, 'série', 'séries') : conta(n, 'filme', 'filmes');
const porNota = (a, b) => (b.nota ?? -1) - (a.nota ?? -1);
const limpo = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const { estreias } = D;
const cats = tipo => D.cat[tipo === 'tv' ? 'series' : 'filmes'];
const catalogo = tipo => tipo === 'tv' ? 'series' : 'filmes';

// Minha lista: mesma chave e mesmo formato do site atual, para ninguém perder os favoritos.
const GUARDADO = 'ranking_series_favoritos', chave = o => catalogo(o.tipo) + '::' + o.t;
let favs; try { favs = new Set(JSON.parse(localStorage.getItem(GUARDADO)) || []); } catch { favs = new Set(); }
const fav = (o, texto) => {
  const s = favs.has(chave(o));
  return `<button class="fav" data-fav="${esc(chave(o))}" aria-pressed="${s}" aria-label="Guardar ${esc(o.t)} na minha lista"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20 4.5 12.6a4.8 4.8 0 0 1 6.8-6.8l.7.7.7-.7a4.8 4.8 0 0 1 6.8 6.8z"/></svg>${texto ? `<span>${s ? 'Na minha lista' : 'Guardar na lista'}</span>` : ''}</button>`;
};
document.addEventListener('click', e => {
  const b = e.target.closest('.fav'); if (!b) return;
  const k = b.dataset.fav, s = !favs.has(k);
  s ? favs.add(k) : favs.delete(k);
  try { localStorage.setItem(GUARDADO, JSON.stringify([...favs])); } catch {}
  b.setAttribute('aria-pressed', s);
  const t = b.querySelector('span'); if (t) t.textContent = s ? 'Na minha lista' : 'Guardar na lista';
});

const aba = t => { document.title = t ? t + ' | Loko da Coberta' : 'Loko da Coberta'; };
const faixa = (titulo, extra = '', marca = '') => {
  topo.className = 'topo interna'; aba(titulo);
  abre.innerHTML = `<div class="faixa"><div class="com">${marca}<h1 tabindex="-1">${esc(titulo)}</h1></div><p id="conta" role="status">${extra}</p></div>`;
};
const cab = t => `<div class="cab"><h2>${t}</h2></div>`;
const cartao = (o, i = 99) => `<article><a href="${url(o)}">${capa(o, 342, i < 6 ? '' : undefined)}<h3>${esc(o.t)}</h3></a><p class="li"><b>${nota(o.nota)}</b><span>${esc(onde(o))}</span>${fav(o)}</p></article>`;

// Parede de pôsteres com filtros. 'fixo' é o que a própria página já decide.
const PORVEZ = 24, vistos = {};
function parede(base, fixo = {}) {
  const [caminho, busca] = location.hash.split('?'), p = new URLSearchParams(busca);
  const sts = servicos.map(([s]) => s).filter(s => base.some(o => o.st === s));
  const gens = fixo.tipo ? cats(fixo.tipo).map(c => [c.key, gr(c.label)]).sort((a, b) => a[1].localeCompare(b[1], 'pt')) : [];
  const op = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
  main.innerHTML = `<div class="container"><div class="filtros">${fixo.tipo ? `<select id="g" aria-label="Gênero">${op('', 'Todos os gêneros')}${gens.map(x => op(...x)).join('')}</select>` : new Set(base.map(o => o.tipo)).size < 2 ? '' : `<div class="seg" role="group" aria-label="Tipo">${[['', 'Tudo'], ['movie', 'Filmes'], ['tv', 'Séries']].map(([v, t]) => `<button data-t="${v}">${t}</button>`).join('')}</div>`}${fixo.st ? '' : `<select id="s" aria-label="Streaming">${op('', 'Todos os streamings')}${sts.map(s => op(s, s)).join('')}</select>`}<select id="o" aria-label="Ordem">${op('', 'Maior nota primeiro')}${op('ano', 'Mais novos primeiro')}${op('az', 'De A a Z')}</select><button class="limpar">Limpar filtros</button></div><div class="parede"></div><button class="bt mais">Mostrar mais</button></div>`;
  const sel = ['g', 's', 'o'].map(k => $('#' + k)).filter(Boolean);
  sel.forEach(x => { x.value = p.get(x.id) || ''; if (x.selectedIndex < 0) x.value = ''; });
  let tipo = p.get('t') || '';
  const ORDEM = { '': porNota, ano: (a, b) => (b.ano || 0) - (a.ano || 0) || porNota(a, b), az: (a, b) => a.t.localeCompare(b.t, 'pt') };
  const pintar = foco => {
    const g = $('#g')?.value, s = $('#s')?.value, n = vistos[location.hash] || PORVEZ;
    const l = base.filter(o => (!tipo || o.tipo === tipo) && (!g || o.cat === g) && (!s || o.st === s)).sort(ORDEM[$('#o').value]);
    $('.parede').innerHTML = l.slice(0, n).map(cartao).join('') || '<p class="nada">Nada por aqui com esses filtros. Troque ou limpe os filtros.</p>';
    $('.mais').hidden = l.length <= n;
    $('.limpar').hidden = !tipo && sel.every(x => !x.value);
    main.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tipo));
    $('#conta').textContent = conta(l.length, 'título', 'títulos');
    if (fixo.tipo) { const x = gens.find(x => x[0] === g), t = (fixo.tipo === 'tv' ? 'Séries' : 'Filmes') + (x ? ': ' + x[1] : ''); $('h1').textContent = t; aba(t); }
    if (foco) main.querySelectorAll('.parede a')[foco]?.focus();
  };
  const mudou = () => {
    const q = new URLSearchParams(); sel.forEach(x => x.value && q.set(x.id, x.value)); if (tipo) q.set('t', tipo);
    history.replaceState(null, '', caminho + (q.size ? '?' + q : '')); atual = location.hash; pintar();
  };
  sel.forEach(x => { x.onchange = mudou; });
  main.querySelectorAll('.seg button').forEach(b => { b.onclick = () => { tipo = b.dataset.t; mudou(); }; });
  $('.limpar').onclick = () => { sel.forEach(x => { x.value = ''; }); tipo = ''; mudou(); sel[0].focus(); };
  $('.mais').onclick = () => { const n = vistos[location.hash] || PORVEZ; vistos[location.hash] = n + PORVEZ; pintar(n); };
  pintar();
}

// Carrossel: cada assunto é uma regra sobre o catálogo. Toda quinta, junto com as dicas, entra o próximo grupo de cinco.
const filme = (...c) => o => o.tipo === 'movie' && c.includes(o.cat), serie = (...c) => o => o.tipo === 'tv' && c.includes(o.cat);
const ASSUNTOS = [
  ['Para rir', filme('comedia')], ['Para ter medo', filme('terror')], ['Ganharam Oscar', o => o.osc], ['Séries de uma temporada só', o => o.tipo === 'tv' && o.temp === 1 && o.sit === 'Finalizada'], ['Filmes de até 1h40', o => o.tipo === 'movie' && o.dur && o.dur <= 100],
  ['Para chorar', filme('drama')], ['Para desconfiar de todos', o => filme('suspence')(o) || serie('misterio')(o)], ['Filmes brasileiros', filme('nacionais')], ['Para maratonar', o => o.tipo === 'tv' && o.temp >= 5], ['Nota 8,5 para cima', o => o.nota >= 8.5],
  ['Para não piscar', filme('ação')], ['Para dar nó na cabeça', o => filme('ficção')(o) || serie('ficcao')(o)], ['Histórias de guerra', filme('guerra')], ['Negócios da máfia', o => filme('mafia_gângsteres')(o) || serie('mafia')(o)], ['Documentários', serie('documentarios')],
  ['Para rir e chorar', filme('comedia_dramatica')], ['Para fugir da realidade', filme('fantasia')], ['Espiões e segredos', o => filme('espionagem')(o) || serie('espionagem')(o)], ['Animes', serie('animes')], ['Para bancar o detetive', o => filme('crimes', 'policial')(o) || serie('crimes', 'policial')(o)],
];
const apelido = n => limpo(n).replace(/[^a-z0-9]+/g, '-');
const semana = Math.floor(Date.parse(D.dicas?.desde || new Date().toISOString().slice(0, 10)) / 6048e5); // 1/1/1970 foi quinta
const CAPAS = ASSUNTOS.slice(semana % 4 * 5, semana % 4 * 5 + 5);
const hash = s => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.codePointAt(0), 16777619); x ^= x >>> 15; return Math.imul(x, 2246822519) >>> 0; };
const fatos = o => `<span class="fatos"><b>Nota ${nota(o.nota)}</b><span>${esc(gr(o.catL))}</span><span>${tempo(o)}</span><span>${esc(onde(o))}</span></span>`;
const seta = d => `<svg viewBox="0 0 12 12" width="18" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
function inicio() {
  topo.className = 'topo'; aba('');
  const ja = new Set([...dicas.movie, ...dicas.tv]);
  const capas = CAPAS.map(([n, f]) => [n, D.obras.filter(o => f(o) && o.b && D.logos[o.st] && !ja.has(o)).sort((a, b) => hash(semana + '/' + a.id) - hash(semana + '/' + b.id)).slice(0, 4).map(o => (ja.add(o), o)), D.obras.filter(f).length]).filter(([, l]) => l.length === 4);
  abre.innerHTML = `<h1 tabindex="-1">Meia hora procurando é meia hora sem filme</h1>${capas.length < 2 ? '' : `
<div class="guia"><div class="abas" id="abas" role="group" aria-label="Escolha uma capa">${capas.map(([n], i) => `<button aria-current="${!i}">${n}</button>`).join('')}</div><div class="vira"><button id="ant" aria-label="Capa anterior">${seta('M8 1 3 6l5 5')}</button><button id="prox" aria-label="Próxima capa">${seta('m4 1 5 5-5 5')}</button></div></div>
<div class="capas" id="capas" tabindex="0" role="group" aria-label="Capas por assunto">${capas.map(([n, [l, ...r], total], i) => `<div class="pacote" role="group" aria-label="${n}"><article class="lead"><img src="${img(l.b, 1280)}" alt="Cena de ${esc(l.t)}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} width="1280" height="720"><div><h3><a href="${url(l)}">${esc(l.t)}</a></h3><p>${esc(l.sin)}</p><p class="fatos">${fatos(l)}</p>${trailer(l)}</div></article><div class="lado">${r.map(o => `<a href="${url(o)}">${capa(o, 185, i ? undefined : '')}<span><h3>${esc(o.t)}</h3>${fatos(o)}</span></a>`).join('')}<a class="bt" href="${rota('assunto', apelido(n))}" aria-label="Ver todos os ${total} títulos de ${n}">Ver todos os ${total}</a></div></div>`).join('')}</div>`}`;
  if (capas.length > 1) girar();
  const est = (tipo, f) => estreias.filter(e => e.tipo === tipo).slice(0, 8).map(e => `<a href="${url(e)}">${capa(e)}<b>${esc(e.t)}</b><small>${esc(f(e))}</small></a>`).join('');
  const temDicas = dicas.movie.length + dicas.tv.length > 0;
  main.innerHTML = `<div class="preto">${temDicas ? `<section class="container">${cab('Dicas da semana')}<div class="oito">${[...dicas.movie, ...dicas.tv].map(o => `<article><span class="cena"><a href="${url(o)}" tabindex="-1" aria-hidden="true"><img src="${img(o.b, 780)}" alt="" loading="lazy" width="780" height="439"></a><span class="tag">${nota(o.nota)}</span>${trailer(o)}</span><h3><a href="${url(o)}">${esc(o.t)}</a></h3><span class="meta"><span>${TIPO[o.tipo]}, ${tempo(o)}</span><strong>${esc(onde(o))}</strong></span><p>${esc(o.sin)}</p></article>`).join('')}</div></section>` : ''}
${estreias.length ? `<section class="container">${cab('Estreias da semana')}<div class="estr">${[['movie', 'Filmes', lancou], ['tv', 'Séries', e => e.onde]].filter(([t]) => estreias.some(e => e.tipo === t)).map(([t, n, f]) => `<div><h3>${n}</h3><div class="est">${est(t, f)}</div></div>`).join('')}</div></section>` : ''}</div>
<section class="container">${cab('O que você assina?')}<div class="serv">${servicos.slice(0, 10).map(([s, n]) => `<a href="${rota('onde', s)}">${logo(s)}<span><b>${esc(s)}</b><small>${n} títulos</small></span></a>`).join('')}</div></section>
<div class="preto"><section class="container">${cab('Comece por um gênero')}<div class="gen">${generos('movie', false).slice(0, 12).join('')}</div></section></div>`;
}

function girar() {
  const C = $('#capas'), A = [...$('#abas').children], passo = () => C.children[1].offsetLeft - C.children[0].offsetLeft, qual = () => Math.round(C.scrollLeft / passo());
  const ir = i => C.scrollTo({ left: (i + A.length) % A.length * passo(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  A.forEach((b, i) => { b.onclick = () => ir(i); }); $('#ant').onclick = () => ir(qual() - 1); $('#prox').onclick = () => ir(qual() + 1);
  let vez = 0;
  C.addEventListener('scroll', () => { const i = qual(); if (i === vez) return; vez = i; A.forEach((b, j) => b.setAttribute('aria-current', i === j)); $('#abas').scrollTo({ left: A[i].offsetLeft - $('#abas').offsetLeft - 16 }); }, { passive: true });
}

function titulo(o) {
  if (!o) return naoTem();
  topo.className = 'topo so'; abre.innerHTML = ''; aba(o.t);
  const est = o.estreia, st = est ? o.onde : o.st;
  const cat = !est && cats(o.tipo).find(c => c.key === o.cat);
  const meta = est ? [TIPO[o.tipo], o.gen.map(esc).join(', '), o.dur ? tempo(o) : '', o.tipo === 'tv' ? (o.temp === 1 ? 'Série nova' : `${o.temp}ª temporada`) : '']
    : [`<a href="${rota(catalogo(o.tipo))}?g=${encodeURIComponent(o.cat)}">${TIPO[o.tipo]}, ${esc(gr(cat.label))}</a>`, o.ano, tempo(o), o.ep ? conta(o.ep, 'episódio', 'episódios') : '', o.sit ? `<span class="sit" data-s="${esc(o.sit)}">${esc(o.sit)}</span>` : '', o.osc ? `<span class="oscar">${conta(o.osc, 'Oscar', 'Oscars')}</span>` : ''];
  const perto = x => Math.abs((x.nota ?? 0) - (o.nota ?? 0));
  const par = est ? [] : D.obras.filter(x => x !== o && x.tipo === o.tipo && x.cat === o.cat).sort((a, b) => perto(a) - perto(b)).slice(0, 6);
  main.innerHTML = `<div class="preto ficha">${o.b ? `<img class="fundo" src="${img(o.b, 1280)}" alt="" width="1280" height="720" fetchpriority="high">` : ''}<div class="container"><a class="volta" href="${origem?.h || rota(catalogo(o.tipo))}">${seta('M8 1 3 6l5 5')}Voltar para ${esc(origem?.t || (o.tipo === 'tv' ? 'Séries' : 'Filmes'))}</a>${capa(o, 500, '')}<div><h1 tabindex="-1">${esc(o.t)}</h1><p class="ficts">${meta.filter(Boolean).map(x => `<span>${x}</span>`).join('')}</p>
<div class="placar">${est ? '' : o.nota == null ? '<p class="sem">Ainda sem nota no IMDb</p>' : `<p class="n">${nota(o.nota)}<small>no IMDb</small></p>`}<p class="ver">${D.logos[st] ? logo(st) : ''}<span>${esc(est ? lancou(o) : onde(o))}<small>${est ? 'Estreia: ' + dia(o.data) : st === SAIU ? 'Nenhum streaming do Brasil tem agora' : st ? 'Confirme no aplicativo antes' : 'Ainda não achamos no Brasil'}</small></span></p></div>
<p class="sin">${esc(o.sin || 'Ainda sem sinopse em português.')}</p><div class="acoes">${trailer(o, true)}${est ? '' : fav(o, true)}</div></div></div></div>
${par.length ? `<section class="container">${cab('Na mesma linha')}<div class="parede">${par.map(x => cartao(x)).join('')}</div></section>` : ''}`;
}

// Conferido em 17/12/2026: Claro na página oficial; Meli+ em guia de 18/09/2026 (a página oficial bloqueia leitura automática); TIM e Vivo no Teletime de 10/2026.
const COMBOS = [['Mercado Livre, Meli+ Total', 'Disney+ com anúncios incluso e 30% de desconto em HBO Max, Paramount+ e Globoplay Premium.', ['Disney+', 'HBO Max', 'Paramount+', 'Globoplay']], ['Mercado Livre, Meli+ Mega', 'Disney+, Netflix e HBO Max com anúncios, mais Apple TV+, inclusos na assinatura.', ['Disney+', 'Netflix', 'HBO Max', 'Apple TV+']], ['Claro tv+', 'Disney+, Prime Video, Netflix, Globoplay, HBO Max e Apple TV+ na mesma assinatura.', ['Disney+', 'Prime Video', 'Netflix', 'Globoplay', 'HBO Max', 'Apple TV+']], ['Amazon Prime', 'O Prime Video vem junto da assinatura, com anúncios. Dentro do aplicativo dá para alugar filmes ou assinar outros canais, pagando à parte.', ['Prime Video']], ['TIM e Vivo', 'As duas vendem combos de streaming. Os da TIM vão de três a nove serviços, e o de entrada tem Netflix e Globoplay.', ['Netflix', 'Globoplay']]];
const SEM = 'nao-confirmado';
function ondeAssistir(s) {
  if (s) {
    const base = D.obras.filter(o => (o.st || SEM) === s); if (!base.length) return naoTem();
    faixa(s === SEM ? 'Streaming não confirmado' : s, '', D.logos[s] ? logo(s) : ''); return parede(base, { st: s });
  }
  faixa('Onde assistir', 'Catálogos do Brasil, conferidos todo dia');
  const c = {}; D.obras.forEach(o => { const k = o.st || SEM; c[k] ??= { movie: 0, tv: 0 }; c[k][o.tipo]++; });
  const outros = Object.keys(c).filter(k => !D.logos[k] && k !== SEM).sort((a, b) => a.localeCompare(b, 'pt'));
  main.innerHTML = `<section class="container"><div class="casas">${servicos.map(([s]) => `<a href="${rota('onde', s)}">${logo(s)}<span><b>${esc(s)}</b><small>${['movie', 'tv'].filter(t => c[s][t]).map(t => nome(t, c[s][t])).join(' e ')}</small></span></a>`).join('')}</div><p class="outros">${outros.map(k => `<a href="${rota('onde', k)}">${esc(k)}</a>`).join('')}<a href="${rota('onde', SEM)}">Não confirmado</a></p></section>
<div class="preto"><section class="container">${cab('Como economizar nos streamings')}<div class="combos">${COMBOS.map(([t, d, l]) => `<article><h3>${t}</h3><p>${d}</p><p class="ic">${l.map(s => logo(s).replace('alt=""', `alt="${s}"`)).join('')}</p></article>`).join('')}</div><p class="aviso">Preços e benefícios mudam o tempo todo. Confira no aplicativo da operadora antes de assinar.</p></section></div>`;
}

function generos(tipo, detalhe = true) {
  const usados = new Set();
  return [...cats(tipo)].sort((a, b) => b.count - a.count).map(c => {
    const l = D.obras.filter(o => o.tipo === tipo && o.cat === c.key && o.b).sort(porNota), o = l.find(o => !usados.has(o.id)) || l[0]; usados.add(o?.id);
    return `<a href="${rota(catalogo(tipo))}?g=${encodeURIComponent(c.key)}">${o ? `<img src="${img(o.b, 300)}" alt="" loading="lazy" width="300" height="169">` : ''}<span>${esc(gr(c.label)).replace("/", "/<wbr>")}${detalhe ? `<small>${nome(tipo, c.count)}, média ${String(c.avg).replace('.', ',')}</small>` : ''}</span></a>`;
  });
}
function categorias() {
  faixa('Categorias', `${cats('movie').length} de filmes e ${cats('tv').length} de séries`);
  main.innerHTML = `<div class="preto"><section class="container">${cab('Filmes')}<div class="gen">${generos('movie').join('')}</div></section><section class="container">${cab('Séries')}<div class="gen">${generos('tv').join('')}</div></section></div>`;
}
const vazio = (t, b, h) => { main.innerHTML = `<div class="container vazio"><p>${t}</p><a class="bt" href="${h}">${b}</a></div>`; };
function lista() {
  faixa('Minha lista');
  const base = D.obras.filter(o => favs.has(chave(o)));
  base.length ? parede(base) : vazio('Sua lista está vazia. Toque no coração de um pôster e ele fica guardado neste aparelho.', 'Ver os filmes', '#/filmes');
}
function busca(q) {
  faixa(q ? 'Busca: ' + q : 'Busca');
  const p = limpo(q).split(/\s+/).filter(Boolean), base = p.length ? D.obras.filter(o => p.every(x => limpo(o.t).includes(x))) : [];
  base.length ? parede(base) : vazio(q ? 'Não achei esse título no catálogo. Confira a grafia ou tente uma palavra só.' : 'Escreva o nome de um filme ou série.', 'Procurar por categoria', '#/categorias');
}
function sobre() {
  faixa('Sobre o Loko');
  main.innerHTML = '<div class="preto"><div class="container sobre"><img src="img/mascote.webp" alt="O mascote do Loko da Coberta segurando uma claquete" width="414" height="576"><div><p class="fala">Esse site foi criado com os filmes e séries que já assisti e que indico pra vocês.</p><p>É um lugar para quem não quer perder tempo escolhendo e quer saber antes se vale a pena.</p><p>O Loko não tem fins lucrativos.</p></div></div></div>';
}
function assunto(a) {
  const x = ASSUNTOS.find(([n]) => apelido(n) === a); if (!x) return naoTem();
  faixa(x[0]); parede(D.obras.filter(x[1]));
}
function naoTem() { faixa('Essa página não existe'); vazio('O título pode ter mudado de endereço.', 'Voltar ao início', '#/'); }

const MENU = [['Início', ''], ['Filmes', 'filmes'], ['Séries', 'series'], ['Onde assistir', 'onde'], ['Categorias', 'categorias'], ['Minha lista', 'lista']];
const TELAS = {
  '': inicio, onde: ondeAssistir, categorias, lista, busca, sobre, assunto,
  filmes: () => { faixa('Filmes'); parede(D.obras.filter(o => o.tipo === 'movie'), { tipo: 'movie' }); },
  series: () => { faixa('Séries'); parede(D.obras.filter(o => o.tipo === 'tv'), { tipo: 'tv' }); },
  titulo: (t, id) => titulo(D.obras.find(o => o.tipo === t && o.id === +id)),
  estreia: (t, id) => titulo(estreias.find(e => e.tipo === t && e.id === +id)),
};
// Voltar devolve a pessoa ao ponto da página em que ela estava.
const rolagem = {}; let atual = null, clicou = false, origem = null;
history.scrollRestoration = 'manual';
addEventListener('scroll', () => { if (atual === location.hash) rolagem[atual] = scrollY; }, { passive: true });
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#/"]'); if (a) clicou = !a.matches('.volta'); }, true);
const FICHA = /^#\/(titulo|estreia)\//;
const campo = $('#busca input');
function abrir() {
  const [, r = '', a = '', b = ''] = location.hash.split('?')[0].split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const primeira = atual === null, y = clicou ? 0 : rolagem[location.hash] || 0; clicou = false;
  // A última página que não é de título é para onde o botão Voltar leva, com filtros e posição.
  if (atual !== null && !FICHA.test(atual)) origem = { h: atual || '#/', t: (atual.split('?')[0].replace(/^#\/?/, '') && document.title.replace(' | Loko da Coberta', '')) || 'o início' };
  if (origem?.h.startsWith('#/assunto')) origem.t = `“${origem.t.replace(/[“”]/g, '')}”`; // evita "Voltar para Para rir"
  atual = location.hash;
  $('#menu').innerHTML = MENU.map(([t, k]) => `<a href="#/${k}"${k === r ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  const m = $('#menu'), x = m.querySelector('[aria-current]'); if (x) m.scrollLeft = x.offsetLeft - m.offsetLeft - 16;
  if (r !== 'busca') campo.value = ''; else if (document.activeElement !== campo) campo.value = a;
  (Object.hasOwn(TELAS, r) ? TELAS[r] : naoTem)(a, b);
  scrollTo(0, y);
  if (!primeira && r !== 'busca') $('h1')?.focus({ preventScroll: true });
}
const procurar = () => {
  const h = rota('busca', campo.value.trim());
  if (location.hash.startsWith('#/busca')) { history.replaceState(null, '', h); abrir(); } else location.hash = h;
};
$('#busca').onsubmit = e => { e.preventDefault(); procurar(); };
campo.oninput = () => { if (campo.value.trim().length > 1 || location.hash.startsWith('#/busca')) procurar(); };
$('#cred').innerHTML = creditos;
addEventListener('hashchange', abrir);
abrir();
