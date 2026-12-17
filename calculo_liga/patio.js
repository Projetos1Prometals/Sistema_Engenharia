// =====================================================================
//  calculo_liga/patio.js — pátio de sucata e retorno (o outro sistema), sem tela
//  Lido pela API ("Atualizar do pátio" na tela Retornos; lerDaApi(), rota engSucata) ou, de
//  reserva, por colagem: na tela do pátio (modo lista), Ctrl+A, Ctrl+C e colar (lerPatio()).
//  Lista copiada (uma linha por recipiente; a célula "Liga · lote" com vários lotes
//  quebra a linha):
//    BER-001  R1-A1  Berço Retorno  CF8M · 49-242 (295,4)
//    CF8M · 45-238 (235,6)  Prometals  51,0  531,0
//  O lote "49-242" é a corrida (refratário-anual) do retorno "49-242-CF8M".
// =====================================================================
import { mesmaLiga } from './calculo.js?v=2.1.32';
import { lerApi } from '../comum/api_prometals.js?v=2.1.32';

const REC = /^\s*([A-Z]{2,5}-\d{1,5})\b/i;                                  // BER-001, TAM-005, BAG-017
const ENDER = /^R\d+-[A-Z]\d+$/i;                                           // R1-A7
const ITEM = /([^·\t\n()]+?)\s*·\s*([^·\t\n()]+?)\s*\(\s*([\d.,]+)\s*\)/g;  // CF8M · 49-242 (295,4)
const ITEM_MAPA = /^\s*([^·\t]+?)\s*·\s*([^·\t]+?)\s*·\s*([\d.,]+)\s*$/;    // CF8M · 49-242 · 295,4 (modo mapa)
// "1.023,0" → 1023; "295,4" → 295.4
const kgBR = s => { s = String(s).trim(); return +(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };
const r1 = v => Math.round(v * 10) / 10;

// Lê o que foi colado. Devolve { recipientes, itens } — itens = um por lote:
// { recipiente, endereco, tipo, sucata, dono, liga, lote, kg }
export function lerPatio(texto) {
  const blocos = [];
  let atual = null;
  for (const l of String(texto || '').replace(/\r/g, '').split('\n')) {
    const m = l.match(REC);
    if (m) { atual = { recipiente: m[1].toUpperCase(), linhas: [l] }; blocos.push(atual); }
    else if (atual) atual.linhas.push(l);
  }
  const recipientes = blocos.map(b => {
    const txt = b.linhas.join('\n');
    const cel = txt.split('\t').map(s => s.trim());
    const lista = cel.length >= 7 && ENDER.test(cel[1]);       // modo lista (tem as colunas)
    let tipo = lista ? cel[2] : ((b.linhas[0].match(/\s([RS])\s*$/) || [])[1] || '');
    if (tipo === 'R') tipo = 'Retorno'; else if (tipo === 'S') tipo = 'Sucata';
    const dono = lista ? cel[cel.length - 3] : ((txt.match(/CLIENTE\s+(.+)/i) || [])[1] || '').trim();
    const itens = [];
    for (const m of txt.matchAll(ITEM)) itens.push({ liga: m[1].trim(), lote: m[2].trim(), kg: kgBR(m[3]) });
    if (!itens.length && !lista) b.linhas.slice(1).forEach(l => { const m = l.match(ITEM_MAPA); if (m) itens.push({ liga: m[1].trim(), lote: m[2].trim(), kg: kgBR(m[3]) }); });
    return { recipiente: b.recipiente, endereco: lista ? cel[1].toUpperCase() : '', tipo, sucata: /sucata/i.test(tipo), dono, itens };
  });
  // o mesmo recipiente duas vezes (colou a lista duas vezes): vale o primeiro
  const vistos = new Set();
  const unicos = recipientes.filter(r => !vistos.has(r.recipiente) && vistos.add(r.recipiente));
  const itens = unicos.flatMap(r => r.itens.map(i => ({ recipiente: r.recipiente, endereco: r.endereco, tipo: r.tipo, sucata: r.sucata, dono: r.dono, ...i })));
  return { recipientes: unicos, itens };
}

// "49-242" → "49-242"; "Sem lote", "3º LOTE" → ''
export const loteCorrida = lote => { const m = String(lote || '').match(/^\s*(\d+)\s*-\s*(\d+)\s*$/); return m ? `${+m[1]}-${+m[2]}` : ''; };

// Liga cada lote ao retorno do sistema pelo nº da corrida (refratário-anual) do código;
// se houver mais de um retorno com o mesmo nº, desempata pela liga.
// Devolve { porRetorno: Map(código → { kg, itens }), semRetorno: itens }
export function juntarComRetornos(itens, retornos, ligas) {
  const porNum = new Map();
  for (const r of retornos) {
    const m = String(r.codigo || '').match(/^\s*(\d+)\s*-\s*(\d+)(?:\s*-|\s*$)/);
    if (!m) continue;
    const k = `${+m[1]}-${+m[2]}`;
    (porNum.get(k) || porNum.set(k, []).get(k)).push(r);
  }
  const porRetorno = new Map(), semRetorno = [];
  for (const i of itens) {
    const cands = porNum.get(loteCorrida(i.lote)) || [];
    const r = cands.length > 1 ? (cands.find(c => mesmaLiga(ligas, c.liga, i.liga)) || null) : cands[0] || null;
    if (!r) { semRetorno.push(i); continue; }
    const x = porRetorno.get(r.codigo) || porRetorno.set(r.codigo, { kg: 0, itens: [] }).get(r.codigo);
    x.kg = r1(x.kg + i.kg);
    x.itens.push(i);
  }
  return { porRetorno, semRetorno };
}

// ---------------------------------------------------------------------
// Estoque = o do pátio (pedido do usuário, 2026-12-10: "um estoque só, nunca duplicar").
// Saldo do retorno = kg no pátio (0 se não está lá) − o que as corridas fundidas DEPOIS da leitura do pátio
// tiraram dele (corrida.fundidaEm > patio.em); as fundidas antes já estão descontadas no pátio.
// Sem lista do pátio, vale o saldo calculado (kg verificado − uso), como antes.
// ---------------------------------------------------------------------
export const depoisDoPatio = (c, patio) => !!(patio && c && c.fundidaEm && c.fundidaEm > patio.em);

// Peso no pátio digitado à mão no retorno (pedido do usuário, 2026-12-11: o romaneio mexeu e a lista ainda não foi lida de novo):
// retorno.patioManual = { kg, em }. Vale enquanto for mais novo que a lista lida; ler o pátio de novo volta a valer a lista.
export const manualValendo = (r, patio) => !!(r && r.patioManual && patio && r.patioManual.em > patio.em);
// Momento do estoque deste retorno: o do peso à mão ou o da lista do pátio
export const refDoRetorno = (r, patio) => manualValendo(r, patio) ? r.patioManual.em : patio && patio.em;

export function aplicarPatio(mapa, retornos, patio, ligas) {
  if (!patio || !patio.itens) return null;
  const j = juntarComRetornos(patio.itens, retornos, ligas);
  for (const r of retornos) {
    const s = mapa.get(r.codigo);
    if (!s) continue;
    const p = j.porRetorno.get(r.codigo) || null;
    const manual = manualValendo(r, patio) ? r.patioManual : null;
    const ref = manual ? manual.em : patio.em;
    const depois = s.usos.filter(u => u.fundidaEm && u.fundidaEm > ref).reduce((t, u) => t + u.kg + u.recarga, 0);
    const kg = manual ? +manual.kg || 0 : p ? p.kg : 0;
    Object.assign(s, { saldoCalculado: s.saldo, patio: p, patioManual: manual, usadoDepois: r1(depois), saldo: r1(Math.max(0, kg - depois)) });
    // nunca negativo: retorno que o romaneio tirou do pátio antes de a corrida ser lançada já está fora da lista
  }
  return j;
}

// Sucata no pátio para um material do cadastro ("SAE 430" ↔ "430"): só a da Prometals (a de cliente fica à parte)
// menos o que as corridas fundidas depois da leitura usaram.
const numSucata = s => String(s || '').toUpperCase().replace(/^\s*(SAE|AISI|INOX)\s*/, '').replace(/[^A-Z0-9]/g, '');
export function sucataNoPatio(patio, material, corridas) {
  if (!patio || !patio.itens || !material) return null;
  const k = numSucata(material.nome);
  const daqui = patio.itens.filter(i => i.sucata && numSucata(i.liga) === k);
  if (!daqui.length) return { kg: 0, deTerceiro: 0, recipientes: [] };
  const nosso = daqui.filter(i => !i.dono || /prometals/i.test(i.dono));
  const depois = corridas.filter(c => depoisDoPatio(c, patio)).reduce((t, c) => t + (+((c.materiais || {})[material.id]) || 0), 0);
  return { kg: r1(nosso.reduce((t, i) => t + i.kg, 0) - depois), deTerceiro: r1(daqui.filter(i => !nosso.includes(i)).reduce((t, i) => t + i.kg, 0)), recipientes: nosso.map(i => i.recipiente) };
}

// O mesmo que lerPatio(), pela API. em = hora da leitura (é ela que separa as corridas fundidas antes e depois).
const RECIPIENTES = { BERCO: 'Berço', TAMBOR: 'Tambor', BAG: 'Bag' };
const CLASSES = { RETORNO: 'Retorno', SUCATA: 'Sucata' };
export async function lerDaApi() {
  const em = new Date().toISOString();
  const dados = await lerApi('engSucata');
  const txt = v => String(v ?? '').trim();
  const nomeDono = d => (/^prometals$/i.test(txt(d)) ? 'Prometals' : txt(d));
  const recipientes = (dados.recipientes || []).map(r => {
    const tipo = classe => [RECIPIENTES[r.tipoRecipiente] || txt(r.tipoRecipiente), CLASSES[classe] || ''].filter(Boolean).join(' ');
    const base = { recipiente: txt(r.recipiente).toUpperCase(), endereco: txt(r.endereco).toUpperCase() };
    const itens = (r.lotes || []).filter(l => +l.kg > 0).map(l => {
      const classe = l.classe || r.classe;
      return { ...base, tipo: tipo(classe), sucata: classe === 'SUCATA', dono: nomeDono(l.dono || r.dono), liga: txt(l.liga), lote: txt(l.lote) || 'Sem lote', kg: r1(+l.kg) };
    });
    return { ...base, tipo: tipo(r.classe), sucata: r.classe === 'SUCATA', dono: nomeDono(r.dono), itens };
  });
  return { recipientes, itens: recipientes.flatMap(r => r.itens), em, daApi: true };
}
