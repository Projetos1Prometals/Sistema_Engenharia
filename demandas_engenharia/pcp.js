// =====================================================================
//  demandas_engenharia/pcp.js — demandas que vêm do PCP · Monitor (app de outra pessoa)
//  Por enquanto pela colagem: no PCP, cartão Engenharia, selecionar a tabela, Ctrl+C e
//  colar aqui. Quando o PCP liberar uma API, lerDaApi() entra no lugar da colagem e o
//  resto (juntarComPcp) continua igual.
//
//  Aceita a tabela da tela do PCP (OP · Pedido · Cliente · Código · Descrição · Qtd · Liga ·
//  Prazo · Moldes · Peso · Processo) e a da impressão (# · OP · Pedido · Cliente · Código ·
//  Descrição · Qtd · Liga). Guarda só OP, Pedido, Cliente, Código, Descrição, Qtd e Liga.
//  Chave de cada linha = pedido + código + descrição (+ nº da repetição: o PCP pode ter duas
//  linhas iguais, ex.: pedido 552 com dois "DESENVOLVIMENTO").
// =====================================================================
import { hoje } from '../comum/casca.js?v=2.1.2';
import { norm } from './base_demandas.js?v=2.1.2';

// Com a coluna Prazo (tela do PCP): as outras são achadas pela posição dela (a última célula só
// "dd/mm"), não contando da esquerda — a caixinha, o "—" da OP e a seleção começada no meio mudam a contagem.
const PELO_PRAZO = { op: -7, pedido: -6, cliente: -5, codigo: -4, descricao: -3, qtd: -2, liga: -1, processo: 3 };
// Sem Prazo (impressão do PCP): a Liga é a última célula preenchida
const PELA_LIGA = { op: -6, pedido: -5, cliente: -4, codigo: -3, descricao: -2, qtd: -1, liga: 0 };
const SO_DATA = /^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/;
// tira a bolinha amarela (Sem BOM), traços e espaços sobrando
const limpo = s => String(s ?? '').replace(/[\u2022\u25CF\u25CB\u2B24]/g, '').replace(/\s+/g, ' ').trim().replace(/^[\u2014\u2013-]$/, '');

// Texto colado → [{ op, pedido, cliente, codigo, descricao, qtd, liga, processo, chave }]
export function lerColagem(texto) {
  const linhas = String(texto || '').replace(/\r/g, '').split('\n');
  const lidas = [];
  for (const l of linhas) {
    const cel = l.split('\t').map(limpo);
    let ancora = -1, mapa = PELO_PRAZO;
    for (let i = cel.length - 1; i >= 0; i--) if (SO_DATA.test(cel[i])) { ancora = i; break; }
    if (ancora < 0) { mapa = PELA_LIGA; for (let i = cel.length - 1; i >= 0; i--) if (cel[i]) { ancora = i; break; } }
    if (ancora < 4) continue;                                       // linha em branco ou que não é da tabela
    const r = Object.fromEntries(Object.entries(mapa).map(([k, d]) => [k, cel[ancora + d] || '']));
    if (!/^\d+([.,]\d+)?$/.test(r.qtd)) continue;                    // cabeçalho ou linha que não é da tabela
    if (!r.pedido && !r.codigo && !r.descricao) continue;
    lidas.push(r);
  }
  // só as da Engenharia (se a coluna Processo veio)
  const comProc = lidas.some(r => r.processo);
  const eng = comProc ? lidas.filter(r => /engenharia/i.test(r.processo)) : lidas;
  const vistas = {};
  eng.forEach(r => {
    const base = [r.pedido, r.codigo, r.descricao].map(norm).join('|');
    vistas[base] = (vistas[base] || 0) + 1;
    r.chave = base + '#' + vistas[base];
  });
  return { linhas: eng, ignoradas: lidas.length - eng.length };
}

// Junta as linhas do PCP com as demandas que já existem.
// Devolve { novas, atualizadas, sairam, removidas, ops } (ops = gravações para banco.emLote)
export function juntarComPcp(linhas, demandas, { listaCompleta = true, col }) {
  const porChave = new Map(demandas.filter(d => d.origem === 'pcp' && d.pcp).map(d => [d.pcp.chave, d]));
  const ops = [], novas = [], atualizadas = [];
  const vistas = new Set();
  for (const r of linhas) {
    vistas.add(r.chave);
    const pcp = { chave: r.chave, op: r.op, pedido: r.pedido, cliente: r.cliente, codigo: r.codigo, descricao: r.descricao, qtd: r.qtd, liga: r.liga };
    const d = porChave.get(r.chave);
    if (!d) {
      const nova = { origem: 'pcp', status: 'a_fazer', observacao: '', andamentos: [], criadoEm: hoje(), pcp };
      novas.push(nova);
      ops.push({ col, id: 'pcp-' + r.chave.replace(/[\/\#?\[\]\s|]+/g, '_').slice(0, 120), dados: nova });
      continue;
    }
    if (JSON.stringify(d.pcp) === JSON.stringify(pcp) && !d.foraDoPcp) continue;
    const novo = { ...d, pcp };
    delete novo.foraDoPcp; delete novo.id;
    atualizadas.push(novo);
    ops.push({ col, id: d.id, dados: novo });
  }
  const sairam = [], removidas = [];
  if (listaCompleta) {
    for (const d of porChave.values()) {
      if (vistas.has(d.pcp.chave) || d.status === 'concluido') continue;
      // não está mais no PCP e ninguém mexeu nela: não há o que guardar
      if (intocada(d)) { removidas.push(d); ops.push({ col, id: d.id, apagar: true }); continue; }
      if (d.foraDoPcp) continue;
      const novo = { ...d, foraDoPcp: hoje() };
      delete novo.id;
      sairam.push(novo);
      ops.push({ col, id: d.id, dados: novo });
    }
  }
  return { novas, atualizadas, sairam, removidas, ops };
}
// Demanda do PCP que ninguém mexeu: A fazer, sem semana marcada, observação nem "o que foi feito"
const intocada = d => (d.status || 'a_fazer') === 'a_fazer' && !d.semana && !d.titulo && !d.observacao && !(d.andamentos || []).some(a => !a.auto);

// Para quando a API do PCP existir: devolve as mesmas linhas de lerColagem().
export async function lerDaApi() {
  throw new Error('A API do PCP ainda não foi ligada.');
}
