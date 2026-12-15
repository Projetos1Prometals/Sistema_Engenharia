// =====================================================================
//  supabase/functions/api-prometals — ponte entre o Sistema Engenharia e a API Prometals (só leitura)
//  A chave da API não pode ficar no navegador nem no GitHub (repositório público): fica nos
//  segredos do Supabase e só esta função a usa.
//
//  Segredos (Supabase → Edge Functions → Secrets):
//    PROMETALS_API_URL   endereço da API (https://script.google.com/macros/s/…/exec)
//    PROMETALS_CHAVE     chave de integração (pm_eng_…)
//  Publicar com "Verify JWT" DESLIGADO: quem confere o acesso é a própria função, pelo login do
//  Firebase (a pessoa tem de estar cadastrada em Usuários e acessos).
//
//  Pedido (POST, text/plain): { token, acao, dados }. Resposta: a mesma da API, { ok, dados } ou { ok, erro, mensagem }.
// =====================================================================
const PROJETO = 'engenharia-prometals';
const ADMINS = ['projetos1@prometals.co'];          // os mesmos de comum/casca.js
const PARAMETROS: Record<string, string[]> = {      // rotas e filtros que passam
  engPcp: ['todos'],
  engCorridas: ['de', 'ate', 'fs'],
  engSucata: ['saidasDe', 'saidasAte'],
};
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};
const responder = (o: unknown) => new Response(JSON.stringify(o), { headers: { ...CORS, 'Content-Type': 'application/json;charset=utf-8' } });
const falha = (erro: string, mensagem: string) => responder({ ok: false, erro, mensagem });

function emailDoToken(token: string): string {
  try {
    const p = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return String(JSON.parse(atob(p)).email || '').toLowerCase();
  } catch { return ''; }
}
// Lê eng_acessos/<e-mail> com o login da própria pessoa: é o Firestore que confere a assinatura do
// token (falso ou vencido → 401) e as regras. 200 = cadastrada; 404 = não cadastrada (só o administrador pode não ter cadastro).
async function liberado(token: string): Promise<boolean> {
  const email = emailDoToken(token);
  if (!email) return false;
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJETO}/databases/(default)/documents/eng_acessos/${encodeURIComponent(email)}`,
    { headers: { Authorization: 'Bearer ' + token } });
  await r.body?.cancel();
  return r.status === 200 || (r.status === 404 && ADMINS.includes(email));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let p: { token?: unknown; acao?: unknown; dados?: Record<string, unknown> };
  try { p = await req.json(); } catch { return falha('JSON_INVALIDO', 'Pedido inválido.'); }
  const acao = String(p?.acao || '');
  if (!Object.hasOwn(PARAMETROS, acao)) return falha('ACAO_INVALIDA', 'Rota inválida.');
  try {
    if (!(await liberado(String(p.token || '')))) return falha('SEM_ACESSO', 'Entre no sistema com um usuário cadastrado.');
    const url = Deno.env.get('PROMETALS_API_URL'), chave = Deno.env.get('PROMETALS_CHAVE');
    if (!url || !chave) return falha('SEM_CHAVE', 'Faltam os segredos PROMETALS_API_URL e PROMETALS_CHAVE no Supabase.');
    const dados: Record<string, unknown> = { chave };
    for (const k of PARAMETROS[acao]) if (p.dados?.[k] !== undefined) dados[k] = p.dados[k];
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao, dados }), redirect: 'follow' });
    return responder(JSON.parse(await r.text()));
  } catch (e) {
    console.error(acao, e instanceof Error ? e.name : 'erro');   // sem o texto do erro: pode trazer o endereço da API
    return falha('ERRO_INTERNO', 'A API Prometals não respondeu. Tente de novo em alguns segundos.');
  }
});
