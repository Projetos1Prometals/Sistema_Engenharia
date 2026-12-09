// =====================================================================
//  demandas_engenharia/pcp.js — demandas que vêm do PCP · Monitor (app de outra pessoa)
//  Por enquanto pela colagem: no PCP, filtrar Processo = ENGENHARIA, selecionar a tabela,
//  Ctrl+C e colar aqui. Quando o PCP liberar uma API, lerDaApi() entra no lugar da
//  colagem e o resto (juntarComPcp) continua igual.
//
//  Colunas do PCP: OP · Pedido · Cliente · Código · Descrição · Qtd · Liga · Prazo · Moldes · Peso · Processo
//  Chave de cada linha = pedido + código + descrição (+ nº da repetição: o PCP pode ter duas
//  linhas iguais, ex.: pedido 552 com dois "DESENVOLVIMENTO").
// =====================================================================
import { hoje } from '../comum/casca.js?v=2.1.0';
import { norm } from './base_demandas.js?v=2.1.0';

const CAMPOS = ['op', 'pedido', 'cliente', 'codigo', 'descricao', 'qtd', 'liga', 'prazo', 'moldes', 'peso', 'processo'];
const CAB = { op: 'op', pedido: 'pedido', cliente: 'cliente', codigo: 'codigo', descricao: 'descricao', qtd: 'qtd', quantidade: 'qtd',
  liga: 'liga', prazo: 'prazo', moldes: 'moldes', 'peso (kg)': 'peso', peso: 'peso', processo: 'processo' };
// tira a bolinha amarela (Sem BOM), traços e espaços sobrando
const limpo = s => String(s ?? '').replace(/[•●○⬤]/g, '').replace(/\s+/g, ' ').trim().replace(/^[—–-]$/, '');

// "23/12" (sem ano) → a data mais perto de hoje; "23/12/2026" → essa data
export function dataDoPcp(txt) {
  const m = String(txt || '').match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return '';
  const dd = m[1].padStart(2, '0'), mm = m[2].padStart(2, '0');
  if (m[3]) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + mm + '-' + dd;
  const ano = +hoje().slice(0, 4);
  const cands = [ano - 1, ano, ano + 1].map(a => `${a}-${mm}-${dd}`);
  const h = hoje(), dist = iso => Math.abs(new Date(iso) - new Date(h));
  return cands.sort((a, b) => dist(a) - dist(b))[0];
}

// Texto colado → [{ op, pedido, cliente, codigo, descricao, qtd, liga, prazo, processo, chave }]
export function lerColagem(texto) {
  const linhas = String(texto || '').replace(/\r/g, '').split('\n');
  let mapa = null;
  const lidas = [];
  for (const l of linhas) {
    const cel = l.split('\t').map(limpo);
    if (!cel.some(Boolean)) continue;
    const n = cel.map(norm);
    if (n.includes('pedido') && n.some(x => x.startsWith('cliente'))) {      // linha de cabeçalho
      mapa = {}; n.forEach((x, i) => { if (CAB[x] && mapa[CAB[x]] == null) mapa[CAB[x]] = i; });
      continue;
    }
    let r;
    if (mapa) r = Object.fromEntries(Object.entries(mapa).map(([k, i]) => [k, cel[i] || '']));
    else {
      // sem cabeçalho: na ordem do PCP. A caixinha de marcar vem como célula vazia no começo.
      const c = cel.slice();
      while (c.length > CAMPOS.length && !c[0]) c.shift();
      if (c.length < 8) continue;
      r = Object.fromEntries(CAMPOS.map((k, i) => [k, c[i] || '']));
    }
    if (!r.pedido && !r.codigo && !r.descricao) continue;
    if (r.qtd && !/^\d+([.,]\d+)?$/.test(r.qtd)) continue;            // linha que não é da tabela
    lidas.push({ ...r, prazo: dataDoPcp(r.prazo) });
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
// Devolve { novas, atualizadas, sairam, concluidasAinda, ops } (ops = gravações para banco.emLote)
export function juntarComPcp(linhas, demandas, { listaCompleta = true, col }) {
  const porChave = new Map(demandas.filter(d => d.origem === 'pcp' && d.pcp).map(d => [d.pcp.chave, d]));
  const ops = [], novas = [], atualizadas = [], concluidasAinda = [];
  const vistas = new Set();
  for (const r of linhas) {
    vistas.add(r.chave);
    const pcp = { chave: r.chave, op: r.op, pedido: r.pedido, cliente: r.cliente, codigo: r.codigo, descricao: r.descricao, qtd: r.qtd, liga: r.liga };
    const d = porChave.get(r.chave);
    if (!d) {
      const nova = { origem: 'pcp', titulo: '', tipo: /desenv/i.test(r.codigo) ? 'Desenvolvimento' : /projeto/i.test(r.codigo) ? 'Projeto' : 'Pedido (PCP)',
        status: 'a_fazer', responsavel: '', previsao: '', prazo: r.prazo, observacao: '', andamentos: [], criadoEm: hoje(), pcp };
      novas.push(nova);
      ops.push({ col, id: 'pcp-' + r.chave.replace(/[\/\\#?\[\]\s|]+/g, '_').slice(0, 120), dados: nova });
      continue;
    }
    if (d.status === 'concluido') concluidasAinda.push(d);
    const mudou = JSON.stringify(d.pcp) !== JSON.stringify(pcp) || d.prazo !== r.prazo || d.foraDoPcp;
    if (!mudou) continue;
    const novo = { ...d, pcp, prazo: r.prazo };
    delete novo.foraDoPcp; delete novo.id;
    atualizadas.push(novo);
    ops.push({ col, id: d.id, dados: novo });
  }
  const sairam = [];
  if (listaCompleta) {
    for (const d of porChave.values()) {
      if (vistas.has(d.pcp.chave) || d.foraDoPcp || d.status === 'concluido') continue;
      const novo = { ...d, foraDoPcp: hoje(), andamentos: [...(d.andamentos || []), { data: hoje(), texto: 'Saiu da lista da Engenharia no PCP', auto: true }] };
      delete novo.id;
      sairam.push(novo);
      ops.push({ col, id: d.id, dados: novo });
    }
  }
  return { novas, atualizadas, sairam, concluidasAinda, ops };
}

// Para quando a API do PCP existir: devolve as mesmas linhas de lerColagem().
export async function lerDaApi() {
  throw new Error('A API do PCP ainda não foi ligada.');
}
