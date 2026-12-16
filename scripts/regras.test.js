// Testes das regras do robô. Uso: node --test scripts/
const test = require('node:test');
const assert = require('node:assert');
const { exibido, situacao, plataforma, confirmar, SAIU } = require('./regras');

const t = (season_number, episode_count) => ({ season_number, episode_count });
const ep = (season_number, episode_number) => ({ season_number, episode_number });
const serie = extra => ({ status: 'Returning Series', seasons: [t(0, 5), t(1, 8), t(2, 8)], last_episode_to_air: ep(2, 8), next_episode_to_air: null, ...extra });

test('exibido: soma só o que foi ao ar, sem especiais', () => {
  assert.deepStrictEqual(exibido(serie()), { seasons: 2, episodes: 16 });
});
test('exibido: temporada futura não conta', () => {
  assert.deepStrictEqual(exibido(serie({ seasons: [t(1, 8), t(2, 8), t(3, 0)] })), { seasons: 2, episodes: 16 });
});
test('exibido: no meio da temporada conta só os episódios exibidos', () => {
  assert.deepStrictEqual(exibido(serie({ last_episode_to_air: ep(2, 3) })), { seasons: 2, episodes: 11 });
});
test('exibido: numeração corrida não infla a soma', () => {
  assert.deepStrictEqual(exibido(serie({ last_episode_to_air: ep(2, 1100) })), { seasons: 2, episodes: 16 });
});
test('exibido: temporada encerrada conta inteira mesmo com data errada na fonte', () => {
  assert.deepStrictEqual(exibido(serie({ last_episode_to_air: ep(2, 1), next_episode_to_air: ep(3, 1) })), { seasons: 2, episodes: 16 });
  assert.deepStrictEqual(exibido(serie({ status: 'Ended', last_episode_to_air: ep(2, 1) })), { seasons: 2, episodes: 16 });
});
test('exibido: sem episódio exibido ou só especial, não opina', () => {
  assert.strictEqual(exibido(serie({ last_episode_to_air: null })), null);
  assert.strictEqual(exibido(serie({ last_episode_to_air: ep(0, 2) })), null);
});

test('situacao', () => {
  assert.strictEqual(situacao(serie({ status: 'Ended' })), 'Finalizada');
  assert.strictEqual(situacao(serie({ status: 'Canceled' })), 'Cancelada');
  assert.strictEqual(situacao(serie({ status: 'Cancelled' })), 'Cancelada');
  assert.strictEqual(situacao(serie({ last_episode_to_air: ep(2, 3), next_episode_to_air: ep(2, 4) })), 'Em exibição');
  assert.strictEqual(situacao(serie({ next_episode_to_air: ep(3, 1) })), 'Renovada');
  assert.strictEqual(situacao(serie({ seasons: [t(1, 8), t(2, 8), t(3, 0)] })), 'Renovada');
  assert.strictEqual(situacao(serie()), 'Aguardando');
  assert.strictEqual(situacao(serie({ next_episode_to_air: ep(0, 6) })), 'Aguardando'); // especial não é renovação
  assert.strictEqual(situacao(serie({ last_episode_to_air: ep(0, 5) })), 'Aguardando');
  assert.strictEqual(situacao(serie({ status: 'Pilot' })), null);
  assert.strictEqual(situacao(serie({ status: undefined })), null);
});

const p = (provider_name, display_priority) => ({ provider_name, display_priority });
test('plataforma: mantém a atual enquanto estiver disponível', () => {
  assert.strictEqual(plataforma('Netflix', { flatrate: [p('Disney Plus', 1), p('Netflix', 9)] }), 'Netflix');
});
test('plataforma: troca pela principal, ignorando canais e desconhecidas', () => {
  const br = { flatrate: [p('HBO Max Amazon Channel', 0), p('Xpto', 1), p('Disney Plus', 5), p('Netflix', 3)] };
  assert.strictEqual(plataforma('Star+', br), 'Netflix');
});
test('plataforma: grátis e com anúncios contam; aluguel e compra não', () => {
  assert.strictEqual(plataforma(null, { free: [p('Globoplay', 1)] }), 'Globoplay');
  assert.strictEqual(plataforma(null, { ads: [p('Netflix Standard with Ads', 1)] }), 'Netflix');
  assert.strictEqual(plataforma('Netflix', { rent: [p('Netflix', 1)], buy: [p('Netflix', 1)] }), SAIU);
});
test('plataforma: sem registro no Brasil é "não sei", não "saiu"', () => {
  assert.strictEqual(plataforma('Netflix', undefined), 'Netflix');
  assert.strictEqual(plataforma(SAIU, undefined), SAIU);
  assert.strictEqual(plataforma(null, undefined), null);
});
test('plataforma: nomes novos da Apple e da Paramount', () => {
  assert.strictEqual(plataforma('Apple TV+', { flatrate: [p('Apple TV', 1)] }), 'Apple TV+');
  assert.strictEqual(plataforma(null, { flatrate: [p('Paramount Plus Premium', 1)] }), 'Paramount+');
});
test('plataforma: serviço extra só aparece quando nenhum principal tem', () => {
  const telecine = p('Telecine Amazon Channel', 0);
  assert.strictEqual(plataforma('Netflix', { flatrate: [telecine] }), 'Telecine');
  assert.strictEqual(plataforma(null, { flatrate: [telecine, p('Netflix', 9)] }), 'Netflix');
  assert.strictEqual(plataforma('Telecine', { flatrate: [telecine, p('Netflix', 9)] }), 'Netflix');
  assert.strictEqual(plataforma('Telecine', { flatrate: [p('Looke', 0), telecine] }), 'Telecine');
});
test('plataforma: só provedor fora do mapa não vira "saiu"', () => {
  assert.strictEqual(plataforma('History', { flatrate: [p('Xpto', 1)] }), 'History');
});

test('confirmar: exige dois dias com o mesmo valor', () => {
  const pend = {};
  assert.strictEqual(confirmar(pend, 'a', SAIU, '2026-12-16'), false);
  assert.strictEqual(confirmar(pend, 'a', SAIU, '2026-12-16'), false);
  assert.strictEqual(confirmar(pend, 'a', SAIU, '2026-12-17'), true);
  assert.deepStrictEqual(pend, {});
});
test('confirmar: valor diferente reinicia a contagem', () => {
  const pend = {};
  confirmar(pend, 'a', 'Netflix', '2026-12-16');
  assert.strictEqual(confirmar(pend, 'a', 'Disney+', '2026-12-17'), false);
  assert.strictEqual(confirmar(pend, 'a', 'Disney+', '2026-12-18'), true);
});
