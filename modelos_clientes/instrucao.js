// =====================================================================
//  modelos_clientes/instrucao.js — leitura da Instrução de Processo (Supabase)
//  Pedido do usuário: as IPs com "Destino do molde" = "Retorno para o cliente"
//  sobem para os Modelos de clientes; as outras só se vinculam (nº da IP, campos
//  vazios, fotos) ao modelo já cadastrado com o mesmo código do produto.
//  O app da Instrução guarda tudo na tabela
//  "kv" (só lê quem faz login): "ip:<n>:data" = JSON da IP (peca.cliente,
//  peca.codigo, peca.descricao, peca.liga, peca.data, peca.destino),
//  "cfg:ips" = lista com cli/cod/desc/liga mais recentes,
//  "p:<n>:<foto>" = foto (caixa_frente, caixa_traseira, macho): "@storage" (arquivo
//  "<n>/<foto>.jpg" no bucket "fotos" do Storage) ou, foto antiga, dataURL.
//  Só lê: nada é gravado na Instrução de Processo.
// =====================================================================
const SUPA_URL = 'https://etvoolebvbycbqoclyyz.supabase.co';
const SUPA_KEY = 'sb_publishable_7rMCjL5sultiZ7lFqZm_Gw_Qc9k7SAJ';   // chave pública (a mesma do app da Instrução)
const SUPA_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';

export const DESTINO_CLIENTE = 'Retorno para o cliente';
// foto da Instrução → tipo da foto aqui
export const FOTOS_IP = { caixa_frente: 'frente', caixa_traseira: 'traseira', macho: 'macho' };
// nome da foto na tela da Instrução (identificação original)
export const NOME_FOTO_IP = { caixa_frente: 'Caixa Frente', caixa_traseira: 'Caixa Traseira', macho: 'Macho' };

let carregando = null;
function carregarSupabase() {
  if (window.supabase && window.supabase.createClient) return Promise.resolve();
  if (!carregando) carregando = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = SUPA_JS;
    s.onload = () => res();
    s.onerror = () => { carregando = null; rej(new Error('não foi possível carregar o Supabase (sem internet?)')); };
    document.head.appendChild(s);
  });
  return carregando;
}

// Pedido do usuário: puxar tudo sozinho. A Instrução só deixa ler com login, então o login é feito
// uma vez e a sessão do Supabase fica guardada neste navegador (localStorage, chave STORAGE_KEY;
// a senha não é guardada). "Desconectar" (sairInstrucao) apaga a sessão.
const STORAGE_KEY = 'pmt-instrucao-sessao';
let cliente = null;
async function supabase() {
  await carregarSupabase();
  if (!cliente) cliente = window.supabase.createClient(SUPA_URL, SUPA_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: STORAGE_KEY },
  });
  return cliente;
}
// Há login guardado? Não carrega nada da internet se nunca foi feito login neste navegador.
export function temSessaoGuardada() {
  try { return !!localStorage.getItem(STORAGE_KEY); } catch { return false; }
}
// Cliente do Supabase com sessão válida, ou null (nunca entrou, ou a sessão venceu)
export async function sessaoInstrucao() {
  if (!temSessaoGuardada()) return null;
  const supa = await supabase();
  const { data } = await supa.auth.getSession();
  return data && data.session ? supa : null;
}
export async function emailInstrucao() {
  const supa = await sessaoInstrucao();
  if (!supa) return '';
  const { data } = await supa.auth.getSession();
  return (data.session && data.session.user && data.session.user.email) || '';
}
// Login na Instrução de Processo (fica guardado neste navegador); devolve o cliente do Supabase
export async function entrarInstrucao(email, senha) {
  const supa = await supabase();
  const { error } = await supa.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'e-mail ou senha da Instrução de Processo errados' : error.message);
  return supa;
}
export async function sairInstrucao() {
  if (temSessaoGuardada()) { const supa = await supabase(); await supa.auth.signOut().catch(() => {}); }
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* sem localStorage */ }
}

// Fotos que existem na Instrução: Set de "n:slot" (só as chaves, sem baixar as imagens). n = só dessa IP.
export async function chavesDeFotos(supa, n = null) {
  const out = new Set(), pag = 1000;
  for (let de = 0; ; de += pag) {
    const { data, error } = await supa.from('kv').select('key').like('key', n != null ? `p:${Number(n)}:%` : 'p:%').range(de, de + pag - 1);
    if (error) throw error;
    (data || []).forEach(({ key }) => { const m = /^p:(\d+):(\w+)$/.exec(key); if (m) out.add(m[1] + ':' + m[2]); });
    if (!data || data.length < pag) break;
  }
  return out;
}

async function listar(supa, prefixo) {
  const out = [], pag = 500;
  for (let de = 0; ; de += pag) {
    const { data, error } = await supa.from('kv').select('key,value').like('key', prefixo + '%').range(de, de + pag - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < pag) break;
  }
  return out;
}
async function ler(supa, chave) {
  const { data, error } = await supa.from('kv').select('value').eq('key', chave).maybeSingle();
  if (error) throw error;
  return data ? data.value : null;
}
const json = v => { try { return typeof v === 'string' ? JSON.parse(v) : v || null; } catch { return null; } };
const txt = v => String(v ?? '').trim();

// Revisões da IP (seção "Revisão" da Instrução): "hdr.rev" = nº da revisão atual; "revs" = comentários
// ([{ n?, txt }], posição i = revisão i+1; o antigo "hdr.revObs" era o comentário da 1ª); "revFotos" =
// revisões registradas pela Engenharia ({ num, data "dd/mm/aaaa hh:mm", obs }). Só o que está na IP:
// revisão sem comentário nem data sai sem eles (nada é inventado). → [{ num, comentario, data, obs }]
export function revisoesDaIP(d) {
  const atual = parseInt(d['hdr.rev'], 10) || 0;
  let revs = Array.isArray(d.revs) ? d.revs : [];
  if (!revs.some(r => txt(r && r.txt)) && txt(d['hdr.revObs'])) revs = [{ txt: d['hdr.revObs'] }];
  const coment = new Map(), reg = new Map();
  revs.forEach((r, i) => { const c = txt(r && r.txt); if (c) coment.set(parseInt(r.n, 10) || i + 1, c); });
  (Array.isArray(d.revFotos) ? d.revFotos : []).forEach(r => { const k = parseInt(r && r.num, 10); if (k > 0) reg.set(k, r); });
  const max = Math.max(atual, 0, ...coment.keys(), ...reg.keys());
  const out = [];
  for (let k = 1; k <= max; k++) {
    const r = reg.get(k) || {};
    out.push({ num: k, comentario: coment.get(k) || '', data: txt(r.data), obs: txt(r.obs) });
  }
  return out;
}

// Todas as IPs: [{ n, codigo, cliente, descricao, liga, data, aprovacao, destino, deCliente, temMacho,
// revisao, revisoes }] (deCliente = destino "Retorno para o cliente"; as outras só servem para vincular
// modelo já cadastrado). Da IP só se leem Dados da Peça, Frente · Traseira · Macho e Revisão.
export async function lerIPs(supa) {
  const lista = json(await ler(supa, 'cfg:ips')) || [];
  const meta = new Map(lista.map(x => [Number(x.n), x]));
  const out = [];
  for (const { key, value } of await listar(supa, 'ip:')) {
    const m = /^ip:(\d+):data$/.exec(key);
    if (!m) continue;
    const d = json(value);
    if (!d) continue;
    const p = d.peca || {};
    const campo = f => txt(d['peca.' + f] ?? p[f]);
    let destino = campo('destino');
    if (destino === 'Volta para o dono') destino = DESTINO_CLIENTE;
    const n = Number(m[1]), x = meta.get(n) || {};
    out.push({
      n,
      codigo: txt(x.cod) || campo('codigo'),
      cliente: txt(x.cli) || campo('cliente'),
      descricao: txt(x.desc) || campo('descricao'),
      liga: txt(x.liga) || campo('liga'),
      data: campo('data') || txt(x.ini),
      aprovacao: campo('aprovacao'),
      destino, deCliente: destino === DESTINO_CLIENTE,
      temMacho: txt(d['macho.on']) === 'Sim',   // "Tem macho?" da IP (sem resposta = não)
      revisao: parseInt(d['hdr.rev'], 10) || 0,
      revisoes: revisoesDaIP(d),
    });
  }
  return out.sort((a, b) => a.n - b.n);
}

// Foto da IP como Blob (ou null se não tiver). O app da Instrução passou a guardar as fotos no Storage
// do Supabase (bucket "fotos", arquivo "<n>/<slot>.jpg"); no "kv" fica só a marca "@storage". Foto
// ainda não migrada continua no "kv" como dataURL.
const ST_BUCKET = 'fotos';
export async function fotoDaIP(supa, n, slot) {
  const v = await ler(supa, `p:${n}:${slot}`);
  if (!v) return null;
  if (String(v).startsWith('data:')) return (await fetch(v)).blob();
  const { data, error } = await supa.storage.from(ST_BUCKET).download(`${Number(n)}/${slot}.jpg`);
  if (error) throw new Error(`foto ${slot} da IP ${n} no Storage: ${error.message || error}`);
  return data && data.size ? (data.type ? data : new Blob([data], { type: 'image/jpeg' })) : null;
}
