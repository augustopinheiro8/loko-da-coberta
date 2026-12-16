// Regras do robô diário: funções puras, sem rede.
const SAIU = 'Saiu do catálogo dos streamings';
const SITUACOES = ['Finalizada', 'Cancelada', 'Em exibição', 'Renovada', 'Aguardando'];

// Nome no TMDB -> nome no site. Revenda de serviço principal (ex.: "HBO Max Amazon Channel") fica de fora de propósito.
const PLATAFORMAS = {
  'Netflix': 'Netflix',
  'Netflix Standard with Ads': 'Netflix',
  'Amazon Prime Video': 'Prime Video',
  'Amazon Prime Video with Ads': 'Prime Video',
  'HBO Max': 'HBO Max',
  'Max': 'HBO Max',
  'Disney Plus': 'Disney+',
  'Apple TV': 'Apple TV+', // a loja (aluguel) aparece como "Apple TV Store"
  'Apple TV+': 'Apple TV+',
  'Apple TV Plus': 'Apple TV+',
  'Paramount Plus': 'Paramount+',
  'Paramount Plus Premium': 'Paramount+',
  'Paramount+': 'Paramount+',
  'Globoplay': 'Globoplay',
  'Crunchyroll': 'Crunchyroll',
};

// Só entram quando nenhum serviço principal tem o título.
const EXTRAS = {
  'Telecine Amazon Channel': 'Telecine',
  'Universal+ Amazon Channel': 'Universal+',
  'Mercado Play': 'Mercado Play',
  'Claro tv+': 'Claro tv+',
  'Claro video': 'Claro video',
  'MGM Plus Amazon Channel': 'MGM+',
  'MGM+ Apple TV Channel': 'MGM+',
  'Sony One Amazon Channel': 'Sony One',
  'Diamond Films Amazon Channel': 'Diamond Films',
  'Lionsgate+ Amazon Channel': 'Lionsgate+',
  'Looke': 'Looke',
  'Looke Amazon Channel': 'Looke',
  'Univer Video': 'Univer Video',
  'Oldflix': 'Oldflix',
  'NetMovies': 'NetMovies',
  'MUBI': 'MUBI',
  'MUBI Amazon Channel': 'MUBI',
  'Pluto TV': 'Pluto TV',
  'Plex': 'Plex',
  'Runtime': 'Runtime',
  'Cindie Amazon Channel': 'Cindie',
  'Belas Artes à La Carte': 'Belas Artes à La Carte',
  'Doc Canal Brasil Amazon Channel': 'Canal Brasil',
};

const temporadas = tv => (tv.seasons || []).filter(s => s.season_number > 0);

// Temporadas e episódios já exibidos, sem especiais; null quando o TMDB não permite saber.
function exibido(tv) {
  const ultimo = tv.last_episode_to_air;
  if (!ultimo || !ultimo.season_number) return null;
  const noAr = temporadas(tv).filter(s => s.season_number <= ultimo.season_number);
  if (!noAr.length) return null;
  // O TMDB às vezes erra datas e aponta como último um episódio do meio de uma temporada já encerrada.
  const proximo = tv.next_episode_to_air;
  const encerrada = tv.status === 'Ended' || (proximo && proximo.season_number > ultimo.season_number);
  const episodes = noAr.reduce((soma, s) => soma + (!encerrada && s.season_number === ultimo.season_number
    ? Math.min(ultimo.episode_number, s.episode_count) // alguns animes usam numeração corrida
    : s.episode_count), 0);
  return { seasons: noAr.length, episodes };
}

function situacao(tv) {
  if (tv.status === 'Ended') return 'Finalizada';
  if (tv.status === 'Canceled' || tv.status === 'Cancelled') return 'Cancelada';
  if (tv.status !== 'Returning Series') return null;
  const ultima = tv.last_episode_to_air ? tv.last_episode_to_air.season_number : 0;
  const proximo = tv.next_episode_to_air && tv.next_episode_to_air.season_number; // 0 = especial
  if (proximo && proximo === ultima) return 'Em exibição';
  if (tv.last_episode_to_air && !ultima) return 'Aguardando'; // último foi especial: não dá para comparar
  if (proximo || temporadas(tv).some(s => s.season_number > ultima)) return 'Renovada';
  // "Returning Series" só quer dizer que não acabou; não é renovação.
  return 'Aguardando';
}

// Plataforma que o site deveria mostrar, dada a oferta do TMDB para o Brasil.
function plataforma(atual, br) {
  if (!br) return atual; // sem registro no Brasil: a fonte não sabe, não é prova de que saiu
  const ofertas = ['flatrate', 'free', 'ads'].flatMap(tipo => br[tipo] || []);
  const nomesEm = mapa => ofertas
    .filter(o => Object.hasOwn(mapa, o.provider_name))
    .sort((a, b) => a.display_priority - b.display_priority)
    .map(o => mapa[o.provider_name]);
  const principais = nomesEm(PLATAFORMAS);
  const nomes = principais.length ? principais : nomesEm(EXTRAS);
  if (nomes.includes(atual)) return atual;
  if (nomes.length) return nomes[0];
  if (ofertas.length || atual === null) return atual; // há oferta que não reconhecemos: não afirmar que saiu
  return SAIU;
}

// true só quando o mesmo valor aparece em dois dias diferentes. Altera `pendentes`.
function confirmar(pendentes, chave, valor, hoje) {
  const p = pendentes[chave];
  if (!p || p.valor !== valor) {
    pendentes[chave] = { valor, desde: hoje };
    return false;
  }
  if (p.desde >= hoje) return false;
  delete pendentes[chave];
  return true;
}

module.exports = { SAIU, SITUACOES, PLATAFORMAS, EXTRAS, exibido, situacao, plataforma, confirmar };
