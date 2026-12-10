// =====================================================================
//  calculo_liga/patio.js — pátio de sucata e retorno (o outro sistema), sem tela
//  Por enquanto por colagem: na tela do pátio (modo lista), Ctrl+A, Ctrl+C e
//  "Colar do pátio" na tela Retornos. Quando houver API, ela entra em lerDaApi()
//  devolvendo o mesmo que lerPatio().
//  Lista copiada (uma linha por recipiente; a célula "Liga · lote" com vários lotes
//  quebra a linha):
//    BER-001  R1-A1  Berço Retorno  CF8M · 49-242 (295,4)
//    CF8M · 45-238 (235,6)  Prometals  51,0  531,0
//  O lote "49-242" é a corrida (refratário-anual) do retorno "49-242-CF8M".
// =====================================================================
import { mesmaLiga } from './calculo.js?v=2.1.17';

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

// Para quando a API do pátio existir: devolve o mesmo que lerPatio().
export async function lerDaApi() {
  throw new Error('A API do pátio ainda não foi ligada.');
}
