// =====================================================================
//  modelos_clientes/sincronizar_ip.js — Instrução de Processo → Modelos de clientes
//  Pedido do usuário: puxar tudo sozinho. Com o login da Instrução guardado
//  neste navegador (instrucao.js), toda tela do módulo, ao abrir (quem edita),
//  roda sincronizarAuto(): TODAS as IPs da categoria Terceiros viram modelo
//  (pedido do usuário, 2026-12-02); as da categoria Interno só se vinculam ao
//  modelo já cadastrado com o mesmo código do produto.
//  Da IP vêm SÓ (pedido do usuário, 2026-12-01):
//   - Dados da Peça → dados do modelo (cliente, código do produto, descrição,
//     liga, data = chegada; só completam campo vazio) e o resumo da IP em
//     modelo.instrucao (nº, aprovação, destino, revisão atual, fotos que a IP tem);
//   - Frente · Traseira · Macho → fotos de ENTRADA, com os bytes originais e a
//     identificação da IP ({ origem:'instrucao', ip, slot }); nunca a mesma 2 vezes;
//   - Revisão → histórico: um evento "revisao" por revisão (id ip-<n>-rev-<k>,
//     atualizado se a IP mudar, nunca duplicado).
//  Associação: nº da IP já gravado no modelo ou, sem ele, o código do produto
//  igual (o mesmo do NW). Nunca pelo nome/descrição. Só lê a Instrução de Processo.
//  No máximo a cada INTERVALO por navegador (a ficha força o modelo aberto).
//  Modelo criado de IP tem id "ip-<n>" (e a chegada "ip-<n>-entrada"): se
//  dois navegadores sincronizarem juntos, gravam o mesmo documento, sem duplicar.
// =====================================================================
import * as banco from '../comum/banco.js?v=2.1.22';
import { aviso, hoje, janela } from '../comum/casca.js?v=2.1.22';
import { S, ED, COL, prefixo, novoId, agoraISO, proximoCodigo, semMeta, redesenhar } from './base_mcli.js?v=2.1.22';
import { guardarOriginal, faseDaFoto } from './fotos.js?v=2.1.22';
import { sessaoInstrucao, entrarInstrucao, lerIPs, fotoDaIP, chavesDeFotos, FOTOS_IP, NOME_FOTO_IP } from './instrucao.js?v=2.1.22';
import { norm, paraData } from './planilha.js?v=2.1.22';

const INTERVALO = 10 * 60 * 1000;          // 10 min entre sincronizações automáticas
const CHAVE_ULTIMA = 'pmt_ip_sinc';
const p2 = n => String(n).padStart(2, '0');
export const idEventoRevisao = (n, k) => `ip-${n}-rev-${k}`;

// IP já trazida = modelo com o mesmo nº de IP (campo ip) ou, sem ele, o mesmo código do produto
export function modeloDaIP(ip) {
  const todos = [...S.modelos.values()];
  return todos.find(m => Number(m.ip) === ip.n)
    || (ip.codigo && todos.find(m => !m.ip && m.codProduto && norm(m.codProduto) === norm(ip.codigo))) || null;
}
// Das IPs lidas: todas as de Terceiros + as de Interno que tenham modelo já cadastrado aqui com o
// mesmo código do produto (essas só vinculam). Código em várias IPs: vale a de Terceiros ou, sem ela, a mais nova.
export function ipsParaTrazer(todas) {
  const cli = todas.filter(ip => ip.deCliente);
  const codCli = new Set(cli.map(ip => norm(ip.codigo)).filter(Boolean));
  const outras = new Map();
  for (const ip of todas) {   // vem em ordem de nº: a mais nova sobrescreve
    if (ip.deCliente || !ip.codigo || codCli.has(norm(ip.codigo))) continue;
    if (modeloDaIP(ip)) outras.set(norm(ip.codigo), ip);
  }
  return [...cli, ...outras.values()].sort((a, b) => a.n - b.n);
}
// IP do modelo: pelo nº guardado ou, sem ele, pelo código do produto (a de cliente; senão a mais nova)
export function ipDoModelo(m, ips) {
  if (m.ip) return ips.find(x => x.n === Number(m.ip)) || null;
  if (!m.codProduto) return null;
  const mesmas = ips.filter(x => x.codigo && norm(x.codigo) === norm(m.codProduto));   // em ordem de nº
  return mesmas.filter(x => x.deCliente).pop() || mesmas.pop() || null;
}

// Resumo da IP guardado no modelo (Dados da Peça + o que a IP tem de fotos + revisão atual)
function resumoIP(ip, existe) {
  return {
    n: ip.n, data: ip.data, cliente: ip.cliente, codigo: ip.codigo, descricao: ip.descricao, liga: ip.liga,
    aprovacao: ip.aprovacao, destino: ip.destino, temMacho: !!ip.temMacho, revisao: ip.revisao || 0,
    fotos: Object.keys(FOTOS_IP).filter(slot => existe.has(ip.n + ':' + slot)),
  };
}
const semLido = o => { const { lidoEm, ...r } = o || {}; return r; };
const mesmo = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// O que a IP não tem (para avisar; nada é preenchido no lugar). r = modelo.instrucao
export function faltasNaIP(r) {
  if (!r) return [];
  const out = [];
  [['cliente', 'Cliente'], ['codigo', 'Código'], ['descricao', 'Descrição'], ['liga', 'Liga']].forEach(([k, nome]) => { if (!r[k]) out.push(`${nome} em branco na IP`); });
  const tem = new Set(r.fotos || []);
  ['caixa_frente', 'caixa_traseira'].forEach(slot => { if (!tem.has(slot)) out.push(`sem foto da ${NOME_FOTO_IP[slot]} na IP`); });
  if (r.temMacho && !tem.has('macho')) out.push('a IP diz que tem macho, mas não tem a foto do macho');
  return out;
}

// Eventos de revisão que faltam ou mudaram na IP → ops (não apaga revisão que saiu da IP: o histórico fica)
function opsRevisoes(ip, mid, clienteId, agora) {
  const ops = [];
  for (const r of ip.revisoes || []) {
    const id = idEventoRevisao(ip.n, r.num);
    const corpo = {
      tipo: 'revisao', modeloId: mid, clienteId: clienteId || '', data: paraData(r.data) || '',
      titulo: `Revisão ${p2(r.num)} da Instrução de Processo (IP ${ip.n})${ip.revisao === r.num ? ' · revisão atual' : ''}`,
      descricao: r.comentario, obs: r.obs, dataIP: r.data, ip: ip.n, revisao: r.num, origem: 'instrucao', fotos: [],
    };
    const velho = S.eventos.get(id);
    if (velho && Object.keys(corpo).every(k => mesmo(velho[k] ?? '', corpo[k] ?? ''))) continue;
    const d = { ...semMeta(velho), ...corpo, criadoEm: (velho && velho.criadoEm) || agora };
    S.eventos.set(id, { ...d, id });
    ops.push({ col: COL.eventos, id, dados: d });
  }
  return ops;
}

// Fotos de entrada que faltam no modelo e que a IP tem: não traz de novo a que já veio desta IP
// (mesmo slot), nem um tipo que o modelo já tenha na entrada.
function slotsQueFaltam(m, ip, existe) {
  const fotos = (m && m.fotos) || [];
  const tipos = new Set(fotos.filter(f => faseDaFoto(f) === 'entrada').map(f => f.tipo));
  const daIP = new Set(fotos.filter(f => Number(f.ip) === ip.n && f.slot).map(f => f.slot));
  return Object.entries(FOTOS_IP).filter(([slot, tipo]) => existe.has(ip.n + ':' + slot) && !daIP.has(slot) && !tipos.has(tipo)).map(([slot]) => slot);
}

// Aplica UMA IP a um modelo (m = null: cria). Baixa só as fotos que faltam. Devolve as ops ([] = nada a fazer).
async function aplicarIP(supa, ip, m, ctx) {
  const { existe, res, porNome, codigos, agora, progresso } = ctx;
  const ops = [];
  const slots = ctx.comFotos === false ? [] : slotsQueFaltam(m, ip, existe);
  const resumo = resumoIP(ip, existe);
  let cid = m ? m.clienteId || '' : '';
  const corpo = { codProduto: ip.codigo, descricao: ip.descricao, liga: ip.liga, ip: ip.n };
  const mud = m ? Object.fromEntries(Object.entries(corpo).filter(([k, v]) => v !== '' && v != null && (m[k] === '' || m[k] == null))) : {};
  const novoResumo = !m || !mesmo(semLido(m.instrucao), resumo);
  const precisaCliente = ip.cliente && !cid;
  const revOps = m ? opsRevisoes(ip, m.id, cid, agora) : [];
  if (m && !slots.length && !Object.keys(mud).length && !novoResumo && !precisaCliente && !revOps.length) return [];   // em dia

  progresso && progresso(`Instrução de Processo: IP ${ip.n}…`);
  if (precisaCliente) {   // cliente pelo nome exato da IP (normalizado); não existe → é criado
    cid = porNome.get(norm(ip.cliente)) || '';
    if (!cid) {
      cid = novoId(); porNome.set(norm(ip.cliente), cid);
      const c = { nome: ip.cliente, criadoEm: agora, origem: 'instrucao' };
      S.clientes.set(cid, { ...c, id: cid });
      ops.push({ col: COL.clientes, id: cid, dados: c }); res.clientes++;
    }
    if (m) mud.clienteId = cid;
  }
  const novas = [];
  for (const slot of slots) {
    try {
      const blob = await fotoDaIP(supa, ip.n, slot);
      if (!blob) { res.indisponiveis.push(`IP ${ip.n}: foto ${NOME_FOTO_IP[slot]} não pôde ser lida`); continue; }
      const id = await guardarOriginal(blob);   // qualidade original, sem recomprimir
      novas.push({ id, tipo: FOTOS_IP[slot], origem: 'instrucao', ip: ip.n, slot });
      res.fotos++;
    } catch (e) { console.warn('foto da IP', ip.n, slot, e); res.falhas++; }
  }
  if (m) {
    if (novas.length) mud.fotos = [...((S.modelos.get(m.id) || m).fotos || []), ...novas];
    if (novoResumo) mud.instrucao = { ...resumo, lidoEm: agora };
    if (Object.keys(mud).length) {
      const d = { ...semMeta(S.modelos.get(m.id)), ...mud, atualizadoEm: agora };
      S.modelos.set(m.id, { ...d, id: m.id });
      ops.push({ col: COL.modelos, id: m.id, dados: d });
      if (Object.keys(mud).some(k => k !== 'instrucao')) res.completados++;
    }
    if (mud.clienteId) revOps.forEach(o => { o.dados.clienteId = cid; });
    ops.push(...revOps);
    res.revisoes += revOps.length;
  } else {
    const id = 'ip-' + ip.n, codigo = proximoCodigo(prefixo('modelo'), codigos);
    codigos.push(codigo);
    const data = paraData(ip.data) || hoje();
    const d = { clienteId: cid, ...corpo, descricao: ip.descricao || ip.codigo || 'IP ' + ip.n, codigo, referencia: '', partes: null, material: '', localizacao: '',
      nfEntrada: '', dataEntrada: data, obs: '', status: 'na_empresa', fotos: novas, ultimaMov: data, criadoEm: agora, origem: 'instrucao',
      instrucao: { ...resumo, lidoEm: agora } };
    S.modelos.set(id, { ...d, id });
    ops.push({ col: COL.modelos, id, dados: d });
    ops.push({ col: COL.eventos, id: id + '-entrada', dados: { tipo: 'entrada', modeloId: id, clienteId: cid, data, nf: '', partes: null,
      descricao: `Importado da Instrução de Processo (IP ${ip.n})`, fotos: [], criadoEm: agora } });
    const rv = opsRevisoes(ip, id, cid, agora);
    ops.push(...rv); res.revisoes += rv.length;
    res.criados++;
  }
  return ops;
}

const novoResultado = () => ({ criados: 0, completados: 0, clientes: 0, fotos: 0, revisoes: 0, falhas: 0, indisponiveis: [], semIP: [] });
function contexto(existe, progresso, comFotos) {
  return {
    existe, progresso, comFotos, res: novoResultado(), agora: agoraISO(),
    porNome: new Map([...S.clientes.values()].filter(c => c.nome).map(c => [norm(c.nome), c.id])),
    codigos: [...S.modelos.values()].map(m => m.codigo),
  };
}

// Grava as IPs (uma a uma: se parar no meio, o que foi feito fica). existe = Set "n:slot" das fotos da
// Instrução (sem ele, é lido aqui). Devolve { criados, completados, clientes, fotos, revisoes, falhas, … }.
export async function importarIPs(supa, ips, { comFotos = true, existe = null, progresso } = {}) {
  const ctx = contexto(existe || await chavesDeFotos(supa), progresso, comFotos);
  for (const ip of ips) {
    try {
      const m = modeloDaIP(ip);
      if (!m && !ip.deCliente) continue;   // IP Interno só vincula, nunca cria modelo
      const ops = await aplicarIP(supa, ip, m, ctx);
      if (ops.length) await banco.emLote(ops);
    } catch (e) { console.error('IP', ip.n, e); ctx.res.falhas++; }
  }
  return ctx.res;
}
// Modelos com código do produto que não acharam IP (nem pelo nº, nem pelo código)
export const modelosSemIP = ips => [...S.modelos.values()].filter(m => m.codProduto && !ipDoModelo(m, ips));

export const textoSemIP = r => (r.semIP && r.semIP.length
  ? ` ${r.semIP.length} modelo(s) com código do produto sem IP correspondente (${r.semIP.slice(0, 3).map(m => m.codigo).join(', ')}${r.semIP.length > 3 ? '…' : ''}).` : '');
export const textoResultado = r => `Instrução de Processo: ${r.criados} modelo(s) novo(s), ${r.completados} vinculado(s) / completado(s)` +
  (r.clientes ? `, ${r.clientes} cliente(s) novo(s)` : '') + `, ${r.fotos} foto(s), ${r.revisoes} revisão(ões) no histórico` +
  (r.indisponiveis.length ? `. Indisponível: ${r.indisponiveis.slice(0, 3).join('; ')}${r.indisponiveis.length > 3 ? '…' : ''}` : '') +
  (r.falhas ? `. ${r.falhas} falha(s): veja o console (F12).` : '.') + textoSemIP(r);
export const mudouAlgo = r => !!(r.criados || r.completados || r.fotos || r.revisoes || r.falhas);

// Automático (base_mcli chama ao abrir a tela). Silencioso: só avisa se mudou algo ou se deu erro.
// Uma coisa de cada vez (sincronização geral e a ficha): sem isso as duas podiam puxar a mesma foto.
let fila = Promise.resolve();
const naFila = fn => { const p = fila.then(fn); fila = p.catch(() => {}); return p; };
let rodando = null;
export function sincronizarAuto({ forcar = false } = {}) {
  if (!ED) return Promise.resolve(null);
  if (!forcar) {
    let ultima = 0;
    try { ultima = Number(localStorage.getItem(CHAVE_ULTIMA)) || 0; } catch { /* sem localStorage */ }
    if (Date.now() - ultima < INTERVALO) return Promise.resolve(null);
  }
  if (!rodando) rodando = naFila(async () => {
    const supa = await sessaoInstrucao();
    if (!supa) return null;
    try { localStorage.setItem(CHAVE_ULTIMA, String(Date.now())); } catch { /* sem localStorage */ }
    const [todas, existe] = await Promise.all([lerIPs(supa), chavesDeFotos(supa)]);
    const r = await importarIPs(supa, ipsParaTrazer(todas), { existe, progresso: t => aviso(t) });
    r.semIP = modelosSemIP(todas);
    if (mudouAlgo(r)) aviso(textoResultado(r), r.falhas ? 'erro' : undefined);
    return r;
  }).catch(e => { console.warn('sincronização com a Instrução de Processo', e); return null; })
    .finally(() => { rodando = null; });
  return rodando;
}

// UM modelo (ficha): Dados da Peça, fotos de entrada e revisões da IP dele.
// Devolve { ip, res } ou lança erro quando não há IP correspondente.
export function puxarDoModelo(supa, mid) { return naFila(() => puxarUm(supa, mid)); }
async function puxarUm(supa, mid) {
  const m = S.modelos.get(mid);
  if (!m) throw new Error('modelo não encontrado');
  const ip = ipDoModelo(m, await lerIPs(supa));
  if (!ip) throw new Error(m.ip ? `a IP nº ${m.ip} não existe mais na Instrução de Processo`
    : m.codProduto ? `nenhuma IP com o código do produto ${m.codProduto}` : 'o modelo não tem nº de IP nem código do produto');
  const ctx = contexto(await chavesDeFotos(supa, ip.n));
  const ops = await aplicarIP(supa, ip, m, ctx);
  if (ops.length) await banco.emLote(ops);
  redesenhar();
  return { ip, res: ctx.res };
}

// Janela de login da Instrução de Processo (o login fica guardado neste navegador). depois(supa) opcional.
export async function janelaLoginInstrucao(depois) {
  janela({
    titulo: 'Conectar à Instrução de Processo',
    html: `<p class="mut" style="margin-top:0">Use o login da Instrução de Processo. Ele fica guardado <b>neste navegador</b> (a senha não é guardada) e, daí em diante,
      as IPs de Terceiros e as fotos de entrada são puxadas sozinhas ao abrir Modelos de clientes. Para tirar, use “Desconectar”.</p>
      <div class="mc-form">
        <label class="campo l2">E-mail<input class="ent" id="ipEmail" type="email" autocomplete="off"></label>
        <label class="campo l2">Senha<input class="ent" id="ipSenha" type="password" autocomplete="off"></label>
      </div>`,
    botoes: [
      { texto: 'Cancelar' },
      { texto: 'Conectar', cls: 'pri', acao: async el => {
        const email = el.querySelector('#ipEmail').value.trim(), senha = el.querySelector('#ipSenha').value;
        if (!email || !senha) { aviso('Preencha o e-mail e a senha da Instrução de Processo.', 'erro'); return false; }
        el.querySelectorAll('footer button').forEach(b => { b.disabled = true; });
        try {
          aviso('Conectando à Instrução de Processo…');
          const supa = await entrarInstrucao(email, senha);

          redesenhar();   // a tela mostra "conectado"
          setTimeout(() => (depois ? depois(supa) : sincronizarAuto({ forcar: true })), 30);   // sem depois: puxa tudo já
        } catch (e) {
          console.error(e);
          aviso('Não foi possível entrar na Instrução de Processo: ' + (e.message || e), 'erro');
          el.querySelectorAll('footer button').forEach(b => { b.disabled = false; });
          return false;
        }
      } },
    ],
  });
}
