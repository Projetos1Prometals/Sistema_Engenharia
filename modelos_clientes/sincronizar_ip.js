// =====================================================================
//  modelos_clientes/sincronizar_ip.js — Instrução de Processo → Modelos de clientes
//  Pedido do usuário: puxar tudo sozinho. Com o login da Instrução guardado
//  neste navegador (instrucao.js), toda tela do módulo, ao abrir (quem edita),
//  roda sincronizarAuto(): IPs "Retorno para o cliente" viram modelo; as de
//  outro destino só se vinculam ao modelo com o mesmo código do produto; e as
//  fotos caixa frente / caixa traseira / macho que faltam entram nas fotos de
//  ENTRADA. No máximo a cada INTERVALO por navegador (a ficha força o modelo
//  aberto). Só lê a Instrução de Processo.
//  Modelo criado de IP tem id "ip-<n>" (e a chegada "ip-<n>-entrada"): se
//  dois navegadores sincronizarem juntos, gravam o mesmo documento, sem duplicar.
// =====================================================================
import * as banco from '../comum/banco.js?v=2.0.6';
import { aviso, hoje, janela } from '../comum/casca.js?v=2.0.6';
import { S, ED, COL, prefixo, novoId, agoraISO, proximoCodigo, semMeta, gravarModelo, redesenhar } from './base_mcli.js?v=2.0.6';
import { enviarFotos, faseDaFoto } from './fotos.js?v=2.0.6';
import { sessaoInstrucao, entrarInstrucao, lerIPs, fotoDaIP, chavesDeFotos, FOTOS_IP } from './instrucao.js?v=2.0.6';
import { norm, paraData } from './planilha.js?v=2.0.6';

const INTERVALO = 10 * 60 * 1000;          // 10 min entre sincronizações automáticas
const CHAVE_ULTIMA = 'pmt_ip_sinc';

// IP já trazida = modelo com o mesmo nº de IP (campo ip) ou, sem ele, o mesmo código do produto
export function modeloDaIP(ip) {
  const todos = [...S.modelos.values()];
  return todos.find(m => Number(m.ip) === ip.n)
    || (ip.codigo && todos.find(m => !m.ip && m.codProduto && norm(m.codProduto) === norm(ip.codigo))) || null;
}
// Das IPs lidas: todas as de cliente + as de outro destino que tenham modelo já cadastrado aqui com o
// mesmo código do produto (essas só vinculam). Código em várias IPs: vale a de cliente ou, sem ela, a mais nova.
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
const tiposDeEntrada = m => new Set(((m && m.fotos) || []).filter(f => faseDaFoto(f) === 'entrada').map(f => f.tipo));

// Grava as IPs. comFotos; existe = Set "n:slot" das fotos da Instrução (null = perguntar uma a uma);
// progresso(texto) opcional. Devolve { criados, completados, clientes, fotos, falhas }.
export async function importarIPs(supa, ips, { comFotos = true, existe = null, progresso } = {}) {
  const res = { criados: 0, completados: 0, clientes: 0, fotos: 0, falhas: 0 };
  const agora = agoraISO();
  const porNome = new Map([...S.clientes.values()].filter(c => c.nome).map(c => [norm(c.nome), c.id]));
  const codigos = [...S.modelos.values()].map(m => m.codigo);
  const fotosFaltando = async (n, jaTem) => {
    const out = [];
    if (!comFotos) return out;
    for (const [slot, tipo] of Object.entries(FOTOS_IP)) {
      if (jaTem.has(tipo) || (existe && !existe.has(n + ':' + slot))) continue;
      try {
        const blob = await fotoDaIP(supa, n, slot);
        if (!blob) continue;
        const [id] = await enviarFotos([blob]);
        out.push({ id, tipo }); res.fotos++;
      } catch (e) { console.warn('foto da IP', n, slot, e); res.falhas++; }
    }
    return out;
  };
  for (let i = 0; i < ips.length; i++) {
    const ip = ips[i];
    try {
      const ops = [];
      const m = modeloDaIP(ip);
      if (!m && !ip.deCliente) continue;   // IP de outro destino só vincula, nunca cria modelo
      // nada a fazer? (já vinculada, com as fotos que a Instrução tem) — não grava nem mostra aviso
      if (m && Number(m.ip) === ip.n && existe) {
        const tem = tiposDeEntrada(m);
        if (!Object.entries(FOTOS_IP).some(([slot, tipo]) => !tem.has(tipo) && existe.has(ip.n + ':' + slot))) continue;
      }
      progresso && progresso(`Instrução de Processo: IP ${ip.n} (${i + 1} de ${ips.length})…`);
      let cid = m ? m.clienteId || '' : '';
      if (ip.cliente && !cid) {
        cid = porNome.get(norm(ip.cliente)) || '';
        if (!cid) {
          cid = novoId(); porNome.set(norm(ip.cliente), cid);
          const c = { nome: ip.cliente, criadoEm: agora, origem: 'instrucao' };
          S.clientes.set(cid, { ...c, id: cid });
          ops.push({ col: COL.clientes, id: cid, dados: c }); res.clientes++;
        }
      }
      const corpo = { clienteId: cid, codProduto: ip.codigo, descricao: ip.descricao || ip.codigo || 'IP ' + ip.n, liga: ip.liga, ip: ip.n };
      if (m) {
        const mud = Object.fromEntries(Object.entries(corpo).filter(([k, v]) => v !== '' && v != null && (m[k] === '' || m[k] == null)));
        const novas = await fotosFaltando(ip.n, tiposDeEntrada(m));   // as da IP são de entrada
        if (novas.length) mud.fotos = [...((S.modelos.get(m.id) || m).fotos || []), ...novas];
        if (Object.keys(mud).length) {
          const d = { ...semMeta(S.modelos.get(m.id)), ...mud, atualizadoEm: agora };
          S.modelos.set(m.id, { ...d, id: m.id });
          ops.push({ col: COL.modelos, id: m.id, dados: d }); res.completados++;
        }
      } else {
        const id = 'ip-' + ip.n, codigo = proximoCodigo(prefixo('modelo'), codigos);
        codigos.push(codigo);
        const data = paraData(ip.data) || hoje();
        const fotos = await fotosFaltando(ip.n, new Set());
        const d = { ...corpo, codigo, referencia: '', partes: null, material: '', localizacao: '', nfEntrada: '', dataEntrada: data, obs: '',
          status: 'na_empresa', fotos, ultimaMov: data, criadoEm: agora, origem: 'instrucao' };
        S.modelos.set(id, { ...d, id });
        ops.push({ col: COL.modelos, id, dados: d });
        ops.push({ col: COL.eventos, id: id + '-entrada', dados: { tipo: 'entrada', modeloId: id, clienteId: cid, data, nf: '', partes: null,
          descricao: `Importado da Instrução de Processo (IP ${ip.n})`, fotos: [], criadoEm: agora } });
        res.criados++;
      }
      if (ops.length) await banco.emLote(ops);   // grava IP por IP: se parar no meio, o que foi feito fica
    } catch (e) { console.error('IP', ip.n, e); res.falhas++; }
  }
  return res;
}
export const textoResultado = r => `Instrução de Processo: ${r.criados} modelo(s) novo(s), ${r.completados} vinculado(s) / completado(s)` +
  (r.clientes ? `, ${r.clientes} cliente(s) novo(s)` : '') + `, ${r.fotos} foto(s)` +
  (r.falhas ? `. ${r.falhas} falha(s): veja o console (F12).` : '.');

// Automático (base_mcli chama ao abrir a tela). Silencioso: só avisa se mudou algo ou se deu erro.
// Uma coisa de cada vez (sincronização geral e fotos da ficha): sem isso as duas podiam puxar a mesma foto.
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
    if (r.criados || r.completados || r.falhas) aviso(textoResultado(r), r.falhas ? 'erro' : undefined);
    return r;
  }).catch(e => { console.warn('sincronização com a Instrução de Processo', e); return null; })
    .finally(() => { rodando = null; });
  return rodando;
}

// Fotos de entrada de UM modelo (ficha): IP pelo nº guardado ou, sem ele, pelo código do produto
// (a de cliente; senão a mais nova). Devolve { ip, novas } ou lança erro.
export function puxarFotosDoModelo(supa, mid) { return naFila(() => puxarFotos(supa, mid)); }
async function puxarFotos(supa, mid) {
  const m = S.modelos.get(mid);
  const ips = await lerIPs(supa);
  let ip = m.ip ? ips.find(x => x.n === Number(m.ip)) : null;
  if (!ip && m.codProduto) {
    const mesmas = ips.filter(x => x.codigo && norm(x.codigo) === norm(m.codProduto));   // em ordem de nº
    ip = mesmas.filter(x => x.deCliente).pop() || mesmas.pop() || null;
  }
  if (!ip) throw new Error(`nenhuma IP ${m.ip ? 'nº ' + m.ip : 'com o código do produto ' + m.codProduto}`);
  const jaTem = tiposDeEntrada(m);
  const novas = [];
  for (const [slot, tipo] of Object.entries(FOTOS_IP)) {
    if (jaTem.has(tipo)) continue;
    const blob = await fotoDaIP(supa, ip.n, slot);
    if (!blob) continue;
    const [fid] = await enviarFotos([blob]);
    novas.push({ id: fid, tipo });
  }
  const atual = S.modelos.get(mid) || m;
  const mud = {};
  if (novas.length) mud.fotos = [...(atual.fotos || []), ...novas];
  if (!atual.ip) mud.ip = ip.n;
  if (Object.keys(mud).length) gravarModelo(mid, mud);
  return { ip, novas };
}

// Janela de login da Instrução de Processo (o login fica guardado neste navegador). depois(supa) opcional.
export async function janelaLoginInstrucao(depois) {
  janela({
    titulo: 'Conectar à Instrução de Processo',
    html: `<p class="mut" style="margin-top:0">Use o login da Instrução de Processo. Ele fica guardado <b>neste navegador</b> (a senha não é guardada) e, daí em diante,
      as IPs de cliente e as fotos de entrada são puxadas sozinhas ao abrir Modelos de clientes. Para tirar, use “Desconectar”.</p>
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
