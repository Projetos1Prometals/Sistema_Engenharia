// =====================================================================
//  calculo_liga/historico_fs.js — OPs dos produtos de cada corrida, sem tela
//  Vêm do "Histórico de Corridas" do outro sistema (Manufatura): um bloco por FS
//  com as OPs que vão para a produção com aquela corrida. Por enquanto por colagem
//  (Corridas → "Colar do histórico (FS)"); a API entra em lerDaApi().
//    FS-0257  SFK  10/12/2026 06:12  almir.rogerio  33 moldes  690,5 kg
//    #  OP  CLIENTE  CÓDIGO  DESCRIÇÃO  MOLDES  PESO  AÇÃO
//    1  3622  AVELINO BRAGAGNOLO…  26SF5560-2  JOGO DE DISCO…  23  540,5 kg
// =====================================================================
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

// Liga cada FS à corrida com o mesmo FS. Devolve { achadas: [{ corrida, bloco, ops, muda }], semCorrida: [bloco] }
export function juntarComCorridas(blocos, corridas) {
  const porFs = new Map();
  for (const c of corridas) { const n = numFs(c.fs); if (n) (porFs.get(n) || porFs.set(n, []).get(n)).push(c); }
  const achadas = [], semCorrida = [];
  for (const [n, b] of blocos) {
    const cs = porFs.get(n) || [];
    if (!cs.length) { semCorrida.push(b); continue; }
    const ops = [...new Set(b.produtos.map(p => p.op))];
    for (const c of cs) achadas.push({ corrida: c, bloco: b, ops, muda: (c.opsProdutos || []).join(',') !== ops.join(',') || JSON.stringify(c.produtos || []) !== JSON.stringify(b.produtos) });
  }
  return { achadas, semCorrida };
}

// Para quando a API do histórico existir: devolve o mesmo que lerHistoricoFs().
export async function lerDaApi() {
  throw new Error('A API do histórico de corridas ainda não foi ligada.');
}
