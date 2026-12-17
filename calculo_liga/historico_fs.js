// =====================================================================
//  calculo_liga/historico_fs.js — OPs dos produtos de cada corrida, sem tela
//  Vêm do "Histórico de Corridas" do outro sistema (Manufatura): um bloco por FS
//  com as OPs que vão para a produção com aquela corrida. Lidas pela API (Corridas →
//  "Buscar OPs do FS"; lerDaApi(), rota engCorridas) ou, de reserva, pela colagem:
//    FS-0257  SFK  10/12/2026 06:12  almir.rogerio  33 moldes  690,5 kg
//    #  OP  CLIENTE  CÓDIGO  DESCRIÇÃO  MOLDES  PESO  AÇÃO
//    1  3622  AVELINO BRAGAGNOLO…  26SF5560-2  JOGO DE DISCO…  23  540,5 kg
// =====================================================================
import { hoje } from '../comum/casca.js?v=2.1.33';
import { lerApi } from '../comum/api_prometals.js?v=2.1.33';

const DIAS_API = 90;          // corridas dos últimos N dias
const FS = /\bFS\s*-?\s*(\d{1,6})\b/i;
const kgBR = s => { s = String(s || '').replace(/kg/i, '').trim(); return +(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };
// "FS-0257", "fs 257" → "257" (para comparar com o FS da corrida)
export const numFs = s => { const m = String(s || '').match(FS); return m ? String(+m[1]) : ''; };

// Lê o que foi colado. Devolve { blocos: Map(nº do FS → { fs, liga, produtos: [{ op, cliente, codigo, descricao, moldes, peso }] }), escondidas }
// escondidas = quantas OPs a página avisou que não apareceram por causa da busca
export function lerHistoricoFs(texto) {
  const blocos = new Map();
  let atual = null, escondidas = 0;
  for (const linha of String(texto || '').replace(/\r/g, '').split('\n')) {
    const cel = linha.split('\t').map(s => s.trim());
    while (cel.length && !cel[0]) cel.shift();          // células vazias no começo (seleção começada antes da tabela)
    const m = linha.match(FS);
    if (m && !/^\s*\d+\s*\t/.test(linha)) {           // cabeçalho do bloco: FS-0257  SFK …
      const n = String(+m[1]);
      const resto = cel.filter(c => c && !FS.test(c));
      atual = blocos.get(n) || { fs: 'FS-' + m[1].padStart(4, '0'), liga: resto[0] || '', produtos: [] };
      blocos.set(n, atual);
      continue;
    }
    const esc = linha.match(/(\d+)\s+outras?\s+OPs?\s+desta corrida/i);
    if (esc) { escondidas += +esc[1]; continue; }
    if (!atual) continue;
    // linha de OP: "1 <tab> 3622 <tab> CLIENTE <tab> CÓDIGO <tab> DESCRIÇÃO <tab> MOLDES <tab> PESO"
    if (cel.length >= 2 && /^\d{1,3}$/.test(cel[0]) && /^\d{3,6}$/.test(cel[1])) {
      const [, op, cliente = '', codigo = '', descricao = '', moldes = '', peso = ''] = cel;
      if (!atual.produtos.some(p => p.op === op && p.codigo === codigo))
        atual.produtos.push({ op, cliente, codigo, descricao, moldes: +moldes || 0, peso: kgBR(peso) });
      continue;
    }
    // sem tabulação: "1 3622 AVELINO …" (só a OP)
    const s = linha.match(/^\s*\d{1,3}\s+(\d{3,6})\s+\S/);
    if (s && !atual.produtos.some(p => p.op === s[1])) atual.produtos.push({ op: s[1], cliente: '', codigo: '', descricao: '', moldes: 0, peso: 0 });
  }
  for (const [k, b] of blocos) if (!b.produtos.length) blocos.delete(k);
  return { blocos, escondidas };
}

// para comparar sem depender da ordem dos campos (o banco pode devolver em outra ordem)
const textoProdutos = l => JSON.stringify((l || []).map(p => [p.op, p.cliente, p.codigo, p.descricao, +p.moldes || 0, +p.peso || 0]));

// Liga cada FS à corrida com o mesmo FS. Devolve { achadas: [{ corrida, bloco, ops, muda }], semCorrida: [bloco] }
export function juntarComCorridas(blocos, corridas) {
  const porFs = new Map();
  for (const c of corridas) { const n = numFs(c.fs); if (n) (porFs.get(n) || porFs.set(n, []).get(n)).push(c); }
  const achadas = [], semCorrida = [];
  for (const [n, b] of blocos) {
    const cs = porFs.get(n) || [];
    if (!cs.length) { semCorrida.push(b); continue; }
    const ops = [...new Set(b.produtos.map(p => p.op))];
    for (const c of cs) achadas.push({ corrida: c, bloco: b, ops, muda: (c.opsProdutos || []).join(',') !== ops.join(',') || textoProdutos(c.produtos) !== textoProdutos(b.produtos) });
  }
  return { achadas, semCorrida };
}

const txt = v => String(v ?? '').trim();
const produtosDaApi = c => (c.ops || []).filter(o => txt(o.op)).map(o => ({ op: txt(o.op), cliente: txt(o.cliente), codigo: txt(o.codigo), descricao: txt(o.descricao), moldes: +o.moldes || 0, peso: +o.peso || 0 }));
async function corridasDaApi() {
  const d = new Date(hoje() + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - DIAS_API);
  return (await lerApi('engCorridas', { de: d.toISOString().slice(0, 10), ate: hoje() })).corridas || [];
}
// O mesmo que lerHistoricoFs(), pela API: corridas dos últimos 90 dias, menos as canceladas
export async function lerDaApi() {
  const blocos = new Map();
  for (const c of await corridasDaApi()) {
    const n = numFs(c.fs), produtos = produtosDaApi(c);
    if (n && c.status !== 'CANCELADA' && produtos.length) blocos.set(n, { fs: c.fs, liga: txt(c.liga), produtos });
  }
  return { blocos, escondidas: 0, daApi: true };
}

// Só um FS (ficha da corrida → "Atualizar do FS"): { fs, liga, produtos }. Não achou, cancelada ou sem OPs: erro com o motivo
// (a ficha não é mexida). FS com mais de 90 dias: segunda leitura, pelo número.
export async function lerFsDaApi(fs) {
  const n = numFs(fs), doFs = l => l.filter(c => numFs(c.fs) === n);
  let cs = doFs(await corridasDaApi());
  if (!cs.length) cs = doFs((await lerApi('engCorridas', { fs: 'FS-' + n.padStart(4, '0') })).corridas || []);
  if (!cs.length) throw new Error('este FS não está no Histórico de Corridas do outro sistema');
  const validas = cs.filter(c => c.status !== 'CANCELADA');
  if (!validas.length) throw new Error('este FS está cancelado no outro sistema');
  const c = validas.filter(x => produtosDaApi(x).length).pop();
  if (!c) throw new Error('este FS está sem OPs no outro sistema');
  return { fs: txt(c.fs), liga: txt(c.liga), produtos: produtosDaApi(c) };
}

// O que muda de uma lista de OPs para a outra: { entraram: [op], sairam: [op], mudaram: [op] (moldes, peso, código…), igual }
export function diferencaOps(opsAntes, prodAntes, produtos) {
  const agora = [...new Set(produtos.map(p => p.op))];
  const da = (l, op) => textoProdutos((l || []).filter(p => p.op === op));
  const entraram = agora.filter(o => !opsAntes.includes(o)), sairam = opsAntes.filter(o => !agora.includes(o));
  const mudaram = agora.filter(o => opsAntes.includes(o) && da(prodAntes, o) !== da(produtos, o));
  return { ops: agora, entraram, sairam, mudaram, igual: !entraram.length && !sairam.length && !mudaram.length };
}
