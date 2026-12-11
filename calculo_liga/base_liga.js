// =====================================================================
//  calculo_liga/base_liga.js — base do módulo Cálculo de Liga
//  Usada por todas as telas do módulo (cada tela é uma página própria):
//  carrega os dados do banco, confere o acesso e guarda os ajudantes comuns.
//  Telas: corridas/, ficha_corrida/, amostras_dia/, retornos/, ligas_normas/,
//  sucatas_ferroligas/ e sistema/configuracoes/.
// =====================================================================
import * as banco from '../comum/banco.js?v=2.1.21';
import { montar, esc, fmt, podeEditar, podeVer, modoLeitura, semAcesso, aviso, endereco } from '../comum/casca.js?v=2.1.21';
import { COL, acharLiga, saldos, normLiga, anoCorrida, corridaPrevista, planoUnificarRetornos } from './calculo.js?v=2.1.21';
import { aplicarPatio, depoisDoPatio, refDoRetorno } from './patio.js?v=2.1.21';
import { LIGAS_INICIAIS, MATERIAIS_INICIAIS, MATERIAIS_NOVOS, CONFIG_INICIAL } from './dados_iniciais.js?v=2.1.21';
import { corPadrao } from './etiquetas_amostras.js?v=2.1.21';

// ---------------------------------------------------------------------
// Estado (dados que chegam do banco)
// ---------------------------------------------------------------------
export const S = {
  ligas: [], materiais: [], retornos: [], corridas: [], config: null,
  patio: null,        // última lista do pátio de sucata e retorno (eng_config/patio; patio.js) — o estoque é o dela
  patioJunto: null,   // { porRetorno, semRetorno } da lista do pátio
  saldos: new Map(), retPorCod: new Map(),
  chegou: {}, servidor: {}, semeado: false,
};
export let C = null;        // #conteudo da página
export let ED = true;       // pode editar a tela aberta? (Usuários e acessos)
export let est = null;      // estado do banco (modo, cfg do Firebase)

export const cfg = () => S.config || CONFIG_INICIAL;
export const ligaDe = nome => acharLiga(S.ligas, nome);
// cor de marcação do retorno: a cadastrada na liga ou, sem ela, a da tabela de cores (etiquetas_amostras.js)
export const corPadraoLiga = l => l ? corPadrao([l.nome, ...(l.apelidos || [])]) : '';
export const corDaLiga = nome => { const l = ligaDe(nome); return (l && l.cor) || corPadraoLiga(l) || corPadrao([nome]); };
export const sucatas = () => S.materiais.filter(m => m.tipo === 'sucata');
export const ferroligas = () => S.materiais.filter(m => m.tipo !== 'sucata');
export function semMeta(o) { const x = { ...o }; delete x.id; delete x._em; delete x._por; return x; }
// Ano a que o contador anual pertence: o gravado ou, em contador antigo (sem ano), o da corrida mais nova
// com aquele nº anual (sem ela, o ano atual)
export function anoDoContador() {
  const c = cfg().contadores || {};
  if (+c.ano) return +c.ano;
  const anos = S.corridas.filter(x => +x.anual === +c.anual).map(x => +anoCorrida(x) || 0).filter(Boolean);
  return anos.length ? Math.max(...anos) : new Date().getFullYear();
}
// Próximos números de corrida (nova corrida e "Reservar corridas"). O nº anual recomeça em 1 a cada ano:
// anual = maior do ano + 1 (o contador só vale se for daquele ano); refratário = contador + 1 (segue entre os anos,
// zera só em "Começar novo refratário").
export function proximosNumeros(ano = new Date().getFullYear()) {
  const c = cfg().contadores || {};
  const doContador = anoDoContador() === +ano ? +c.anual || 0 : 0;
  const maxAnual = Math.max(doContador, ...S.corridas.filter(x => anoCorrida(x) === String(ano)).map(x => +x.anual || 0));
  // previstas já numeradas (reservadas na planilha ou aqui) seguram o nº do refratário
  const maxRefPrev = Math.max(0, ...S.corridas.filter(x => corridaPrevista(x) && +anoCorrida(x) >= anoDoContador()).map(x => +x.refratario || 0));
  return { anual: maxAnual + 1, refratario: Math.max(+c.refratario || 0, maxRefPrev) + 1 };
}
// Grava os contadores depois de salvar/reservar corridas: só avança.
// Anual: ano mais novo, ou mesmo ano com anual maior (aí o refratário vai junto, como sempre foi).
// fundindo (corrida nova ou prevista que recebeu a carga agora): o refratário avança mesmo com anual menor —
// a reservada pode ser fundida depois de corridas de nº anual maior.
export function avancarContadores(ano, anual, refratario, { fundindo = false } = {}) {
  const c = cfg().contadores || {}, anoCt = anoDoContador();
  const ct = { ano: anoCt, anual: +c.anual || 0, refratario: +c.refratario || 0 };
  let mudou = false;
  if (+ano > anoCt || (+ano === anoCt && +anual >= ct.anual)) { Object.assign(ct, { ano: +ano, anual: +anual, refratario: +refratario || 0 }); mudou = true; }
  if (fundindo && +refratario > ct.refratario) { ct.refratario = +refratario; mudou = true; }
  return mudou ? banco.salvar(COL.config, 'liga', { ...cfg(), contadores: ct }) : null;
}

// Endereço de uma tela do módulo: url('ficha_corrida', { id }) → calculo_liga/ficha_corrida/index.html?id=…
export const url = (tela, params) => endereco(tela === 'configuracoes' ? 'sistema/configuracoes' : 'calculo_liga/' + tela, params);

function recalcular() {
  S.retPorCod = new Map(S.retornos.map(r => [r.codigo, r]));
  S.saldos = saldos(S.retornos, S.corridas);
  S.patioJunto = aplicarPatio(S.saldos, S.retornos, S.patio, S.ligas);   // com lista do pátio: saldo = pátio
}

// ---------------------------------------------------------------------
// Início de cada tela
//   tela: id em Usuários e acessos (corridas, retornos…)   menu: item do menu marcado
//   desenhar(): monta a tela quando os dados chegam. Depois, a tela registra em
//   aoMudarDados() o que refazer quando os dados mudam no banco.
// ---------------------------------------------------------------------
let desenhar = null, desenhado = false, atualizarTela = null;
export const aoMudarDados = fn => { atualizarTela = fn; };

export async function iniciarTela({ tela, menu, trilha, desenhar: d }) {
  est = await montar({ ativo: menu || tela, trilha });
  C = document.getElementById('conteudo');
  if (!podeVer(tela)) { semAcesso(C); return false; }   // sem acesso: nem lê os dados
  ED = podeEditar(tela);
  modoLeitura(!ED);
  C.innerHTML = '<div class="vazio">Carregando dados…</div>';
  desenhar = d;
  banco.ouvirColecao(COL.ligas, (l, i) => { S.ligas = l.sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || String(a.nome).localeCompare(b.nome)); chegou('ligas', i); }, erroBanco);
  banco.ouvirColecao(COL.materiais, (l, i) => { S.materiais = l.sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999)); chegou('materiais', i); }, erroBanco);
  banco.ouvirColecao(COL.retornos, (l, i) => { S.retornos = l; chegou('retornos', i); }, erroBanco);
  banco.ouvirColecao(COL.corridas, (l, i) => { S.corridas = l; chegou('corridas', i); }, erroBanco);
  banco.ouvirDoc(COL.config, 'liga', (d2, i) => { S.config = d2; chegou('config', i); }, erroBanco);
  // lista do pátio (sem ela, o saldo é o calculado); se não puder ler, segue sem ela
  banco.ouvirDoc(COL.config, 'patio', (d2, i) => { S.patio = d2; chegou('patio', i); }, e => { console.warn('pátio', e); S.patio = null; chegou('patio'); });
  return true;
}

function chegou(nome, info) {
  S.chegou[nome] = true;
  if (!info || !info.doCache) S.servidor[nome] = true;
  recalcular();
  if (!['ligas', 'materiais', 'retornos', 'corridas', 'config', 'patio'].every(k => S.chegou[k])) return;
  semearSePreciso();
  unificarRetornos();
  if (!desenhado) { desenhado = true; window.scrollTo(0, 0); desenhar(); }
  else if (atualizarTela) atualizarTela();
}

function erroBanco(e) {
  const permissao = e && /permission/i.test(e.code || e.message || '');
  C.innerHTML = `<div class="faixa verm">${permissao
    ? 'Seu usuário não tem permissão para ler os dados do Cálculo de Liga. Peça para a Engenharia liberar em Usuários e acessos.'
    : 'Erro ao ler o banco de dados: ' + esc(e && (e.message || e.code))}</div>`;
}

// ---------------------------------------------------------------------
// Uma corrida = um retorno, com o código só refratário-anual (pedido do usuário, 2026-12-10).
// Junta "6-269" e "6-269-SFK" num só e tira a liga dos códigos antigos; corridas e certificados que apontavam
// para o código antigo passam a apontar para o novo. Roda ao abrir (quem edita), com os dados do servidor;
// depois de feito, não acha mais nada (e roda de novo sozinho se uma importação trouxer códigos com a liga).
// ---------------------------------------------------------------------
let unificando = false;
async function unificarRetornos() {
  if (unificando || !['retornos', 'corridas', 'ligas'].every(k => S.servidor[k])) return;
  if (!podeEditar('retornos') && !podeEditar('corridas')) return;
  const base = { retornos: S.retornos, corridas: S.corridas, ligas: S.ligas, idSeguro: banco.idSeguro, colCerts: 'eng_certificados' };
  if (!planoUnificarRetornos(base).troca.size) return;
  unificando = true;
  try {
    let certs = [];
    try { certs = await banco.lerColecao('eng_certificados'); } catch (e) { console.warn('certificados', e); }
    const { ops, troca } = planoUnificarRetornos({ ...base, retornos: S.retornos, corridas: S.corridas, certs });
    if (ops.length) {
      await banco.emLote(ops);
      aviso(`Retornos: código só com refratário-anual (${troca.size} código(s) sem a liga; repetidos da mesma corrida juntados).`);
    }
  } catch (e) { console.warn('unificar retornos', e); }
  setTimeout(() => { unificando = false; }, 5000);   // dá tempo de as gravações voltarem pelo ouvinte
}

// O uso desta corrida já está descontado no saldo? Com lista do pátio, só o das corridas fundidas depois dela.
export const usoNoSaldo = c => !S.patio || depoisDoPatio(c, S.patio);
// O uso deste retorno pela corrida já está descontado? Com peso no pátio digitado à mão, conta a partir dele.
export const usoNoSaldoDoRetorno = (c, codigo) => !S.patio || !!(c && c.fundidaEm && c.fundidaEm > refDoRetorno(S.retPorCod.get(codigo), S.patio));

// Primeira vez (banco vazio): grava ligas, sucatas/ferroligas e configuração da planilha.
// Só decide depois que o servidor confirmar que está vazio, para nunca sobrescrever dados reais.

async function semearSePreciso() {
  if (S.semeado) return;
  if (!podeEditar('config') && !podeEditar('ligas')) return;
  const confirmado = ['ligas', 'materiais', 'config'].every(k => S.servidor[k]);
  if (!confirmado) return;
  S.semeado = true;
  const primeiro = !S.ligas.length || !S.materiais.length || !S.config;
  const ops = [];
  if (!S.ligas.length) LIGAS_INICIAIS.forEach((l, i) => { const { id, ...dados } = l; ops.push({ col: COL.ligas, id: id || normLiga(l.nome), dados: { ...dados, ordem: i } }); });
  // 2026-11: a liga "FB" passou a se chamar "A-532 (FB)" (o retorno continua 34-227-FB; o FB vira apelido)
  const fb = S.ligas.find(l => l.nome === 'FB');
  // 2026-12: sucatas com código do NW que faltavam (uma vez só: a lista do que já entrou fica em config.materiaisSemeados;
  // se o material já existe com o mesmo número no nome, só completa o código MP vazio)
  if (S.config && podeEditar('config')) {
    const feitos = S.config.materiaisSemeados || [];
    const novos = MATERIAIS_NOVOS.filter(m => !feitos.includes(m.id));
    if (novos.length) {
      const num = s => (String(s || '').match(/\d{3,4}/) || [''])[0];
      const ordem = Math.max(0, ...S.materiais.map(m => +m.ordem || 0)) + 1;
      novos.forEach((m, i) => {
        const ja = S.materiais.find(x => x.id === m.id || (x.tipo === m.tipo && num(x.nome) === num(m.nome)));
        if (!ja) ops.push({ col: COL.materiais, id: m.id, dados: { ...m, ativo: true, ordem: ordem + i } });
        else if (!ja.mp) ops.push({ col: COL.materiais, id: ja.id, dados: { ...semMeta(ja), mp: m.mp } });
      });
      ops.push({ col: COL.config, id: 'liga', dados: { ...semMeta(S.config), materiaisSemeados: [...feitos, ...novos.map(m => m.id)] } });
    }
  }
  if (fb && podeEditar('ligas')) ops.push({ col: COL.ligas, id: fb.id, dados: { ...semMeta(fb), nome: 'A-532 (FB)', apelidos: [...new Set(['FB', ...(fb.apelidos || [])])] } });
  if (!S.materiais.length) MATERIAIS_INICIAIS.forEach(m => ops.push({ col: COL.materiais, id: m.id, dados: m }));
  if (!S.config) ops.push({ col: COL.config, id: 'liga', dados: CONFIG_INICIAL });
  if (ops.length) {
    try { await banco.emLote(ops); } catch (e) { console.warn('semear', e); return; }
    if (primeiro) aviso('Primeiro acesso: ligas, sucatas e ferroligas carregadas da planilha.');
    else if (ops.some(o => o.col === COL.materiais)) aviso('Sucatas atualizadas: SAE 310 (MP00413) e código MP da SAE 1045 (MP00085).');
  }
}

// ---------------------------------------------------------------------
// Pequenos ajudantes de HTML
// ---------------------------------------------------------------------
export const ent = (attrs, valor = '') => `<input class="ent" ${attrs} value="${esc(valor == null ? '' : valor)}">`;
export const entNum = (attrs, valor) => `<input class="ent num" inputmode="decimal" autocomplete="off" ${attrs} value="${esc(valor == null || valor === '' ? '' : String(valor).replace('.', ','))}">`;
export const optLigas = (sel, vazio = 'Escolha a liga…') => `<option value="">${vazio}</option>` +
  S.ligas.map(l => `<option value="${esc(l.nome)}" ${ligaDe(sel) && ligaDe(sel).id === l.id ? 'selected' : ''}>${esc(l.nome)}</option>`).join('');
export const fmtComp = v => (v == null || v === '' ? '' : fmt(v, 2));
export const fmtFaixa = f => !f ? '' : `${fmtComp(f[0])} – ${f[1] == null || f[1] === '' ? '…' : fmtComp(f[1])}`;
