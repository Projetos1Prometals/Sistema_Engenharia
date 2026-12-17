// =====================================================================
//  comum/api_prometals.js — leitura do sistema Prometals (PCP, Histórico de corridas, Sucata)
//  API só de leitura: engPcp, engCorridas e engSucata. A chave NÃO fica aqui: quem chama a API é a
//  ponte no Supabase (supabase/functions/api-prometals), que confere o login do Firebase da pessoa.
// =====================================================================
import { tokenLogin } from './banco.js?v=2.1.31';
import { esc } from './casca.js?v=2.1.31';

const PONTE = 'https://etvoolebvbycbqoclyyz.supabase.co/functions/v1/super-handler';   // nome com que a função api-prometals foi criada no Supabase (não dá para renomear)
const MENSAGENS = {
  CHAVE_INVALIDA: 'a chave da API foi trocada ou está errada; atualize PROMETALS_CHAVE no Supabase',
  LIMITE: 'muitas leituras no mesmo minuto; espere um minuto e tente de novo',
};

// Devolve o "dados" da resposta; se não der, lança um erro com o motivo em português.
export async function lerApi(acao, dados = {}) {
  const token = await tokenLogin();
  if (!token) throw new Error('a leitura direta só funciona com o login do sistema (não no modo local)');
  let r;
  try {
    // text/plain: pedido simples, sem a consulta prévia de CORS
    const resp = await fetch(PONTE, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token, acao, dados }), signal: AbortSignal.timeout(60000) });
    r = await resp.json();
  } catch (e) {
    console.warn('API Prometals', e);
    throw new Error(e.name === 'TimeoutError' ? 'o outro sistema demorou demais para responder' : 'não consegui falar com a ponte no Supabase (sem internet ou ponte não publicada)');
  }
  if (!r || !r.ok) throw new Error((r && (MENSAGENS[r.erro] || r.mensagem || r.message || r.erro)) || 'resposta inválida');
  return r.dados || {};
}

// ---------------------------------------------------------------------
// Janela "ler do outro sistema": lê pela API ao abrir; a colagem fica recolhida, de reserva.
//   htmlLeitura(passos, caixa): a parte de cima da janela (caixa = <textarea> e o que for só da colagem)
//   ligarLeitura(el, { ler, aoLer, aoColar }): aoLer(lido) com o que veio da API; aoColar(texto) ao colar
// ---------------------------------------------------------------------
export const htmlLeitura = (passos, caixa) => `
  <div data-api style="display:flex;gap:10px;align-items:center;margin-bottom:10px"><span class="mut" data-api-txt style="flex:1"></span><button class="btn peq" type="button" data-api-ler>Ler de novo</button></div>
  <details data-api-colar style="margin-bottom:10px"><summary class="mut" style="cursor:pointer">Colar à mão (se a leitura direta falhar)</summary>
    <ol style="margin:8px 0 10px;padding-left:20px;line-height:1.6">${passos.map(p => `<li>${p}</li>`).join('')}</ol>${caixa}</details>`;

export function ligarLeitura(el, { ler, aoLer, aoColar }) {
  const txt = el.querySelector('[data-api-txt]'), bt = el.querySelector('[data-api-ler]'), t = el.querySelector('[data-api-colar] textarea');
  const buscar = async () => {
    bt.disabled = true;
    txt.textContent = 'Lendo do sistema Prometals…';
    try {
      const lido = await ler();
      if (t.value.trim()) { txt.textContent = 'Valendo o que foi colado.'; return; }   // colou enquanto lia
      txt.textContent = 'Lido agora do sistema Prometals. Confira e clique em "Trazer para o sistema".';
      aoLer(lido);
    } catch (e) {
      console.warn('leitura', e);
      txt.innerHTML = `<span class="txt-verm">Não consegui ler: ${esc(e.message)}.</span>`;
      el.querySelector('[data-api-colar]').open = true;
    } finally { bt.disabled = false; }
  };
  bt.onclick = () => { t.value = ''; aoColar(''); buscar(); };
  t.oninput = () => { if (t.value.trim()) txt.textContent = 'Valendo o que foi colado.'; aoColar(t.value); };
  buscar();
}
