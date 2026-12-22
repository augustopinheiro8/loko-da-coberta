// Confere a ligação com o Instagram. Só lê: não publica nada e nunca mostra o token.
// Uso: IG_TOKEN no ambiente; node scripts/social/conferir-instagram.js
const API = 'https://graph.instagram.com/v27.0';

async function conferir(token, buscar = fetch) {
  if (!token) throw new Error('falta IG_TOKEN');
  const ler = async (caminho, fields) => {
    try {
      const r = await buscar(`${API}/${caminho}?${new URLSearchParams({ fields, access_token: token })}`, { signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`);
      return j.data?.[0] ?? j; // a documentação mostra os dois formatos
    } catch (e) {
      throw new Error(`Instagram, ${caminho.replace(/^\d+/, 'conta')}: ${e.message.replaceAll(token, '***')}`);
    }
  };
  const conta = await ler('me', 'user_id,username,account_type');
  if (!conta.user_id) throw new Error('Instagram, me: resposta sem user_id');
  const limite = await ler(`${conta.user_id}/content_publishing_limit`, 'quota_usage,config');
  return { usuario: conta.username, tipo: conta.account_type, usados: limite.quota_usage, total: limite.config?.quota_total };
}

if (require.main === module) {
  conferir(process.env.IG_TOKEN)
    .then(c => console.log(`Ligado a @${c.usuario} (${c.tipo}). Publicações nas últimas 24 h: ${c.usados} de ${c.total}.`))
    .catch(e => { console.error(`::error::${e.message}`); process.exitCode = 1; });
}

module.exports = { conferir };
