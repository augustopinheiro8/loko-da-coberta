// Chama o Claude da assinatura. Com ferramentas, devolve também os endereços que ele viu de verdade.
const { spawn } = require('child_process'), os = require('os'), fs = require('fs'), path = require('path');
const vazia = fs.mkdtempSync(path.join(os.tmpdir(), 'loko-ia-'));
const t = { type: 'string' }, obj = p => ({ type: 'object', additionalProperties: false, required: Object.keys(p), properties: p }), lista = i => ({ type: 'array', items: i });
const ia = (sistema, pedido, esquema, { modelo = 'opus', ferramentas = '', esforco } = {}) => new Promise((ok, erro) => {
  const arq = path.join(vazia, `s${Math.random().toString(36).slice(2)}.md`); fs.writeFileSync(arq, sistema);
  const env = { ...process.env }; for (const k of Object.keys(env)) if (/^CLAUDE|^ANTHROPIC|TOKEN|API_KEY/.test(k) && k !== 'CLAUDE_CODE_OAUTH_TOKEN') delete env[k]; // só a chave dele
  if (env.CLAUDE_CODE_OAUTH_TOKEN) env.CLAUDE_CODE_OAUTH_TOKEN = env.CLAUDE_CODE_OAUTH_TOKEN.replace(/\s+/g, ''); // colado do terminal, vem com quebra de linha
  const args = ['-p', '--safe-mode', '--no-session-persistence', '--model', modelo, '--tools', ferramentas, '--system-prompt-file', arq, '--verbose', '--output-format', 'stream-json', '--json-schema', JSON.stringify(esquema)];
  if (esforco) args.push('--effort', esforco);
  if (ferramentas) args.push('--allowedTools', ferramentas);
  const p = spawn(path.join(os.homedir(), '.local/bin', process.platform === 'win32' ? 'claude.exe' : 'claude'), args, { cwd: vazia, env, timeout: 6 * 6e4 });
  let s = '', e = ''; p.stdout.on('data', d => s += d); p.stderr.on('data', d => e += d); p.on('error', erro);
  p.on('close', c => {
    try {
      const l = s.split('\n').filter(Boolean).map(x => JSON.parse(x)), r = l.find(x => x.type === 'result');
      if (r.is_error || !r.structured_output) throw 0;
      // Só resultado de ferramenta conta como endereço visto; o que o modelo escreve não conta
      const vistos = new Set(l.filter(x => x.type === 'user').flatMap(x => JSON.stringify(x).match(/https?:\/\/[^\s"'\\)<>\]]+/g) || []));
      for (const x of l) if (x.type === 'assistant') for (const b of x.message.content) if (b.type === 'tool_use' && b.name === 'WebFetch') vistos.add(b.input.url);
      ok({ saida: r.structured_output, custo: r.total_cost_usd, ms: r.duration_ms, vistos });
    } catch { erro(new Error(`claude saiu com ${c}: ${(s.slice(-600) + e).slice(0, 900)}`)); }
  });
  p.stdin.on('error', () => {}); p.stdin.end(pedido);
});
module.exports = { ia, t, obj, lista };
