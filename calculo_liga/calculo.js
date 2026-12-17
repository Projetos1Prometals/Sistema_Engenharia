// =====================================================================
//  calculo_liga/calculo.js — as contas do Cálculo de Liga (sem tela).
//  Mesma lógica da aba CALCULO DE CARGA da planilha:
//    composição estimada (%) = soma(kg do material × teor %) ÷ carga total
// =====================================================================

export const ELEMENTOS = ['C', 'Si', 'Mn', 'Cr', 'Ni', 'V', 'Nb', 'Mo', 'S', 'Cu', 'W', 'Ti', 'Al'];
// Elementos que só aparecem no resultado do laboratório (e no certificado), não no cálculo da carga.
// ELEMENTOS + ELEMENTOS_LAB_EXTRA = os 20 elementos do certificado de qualidade.
export const ELEMENTOS_LAB_EXTRA = ['P', 'Co', 'Pb', 'Sn', 'B', 'Mg', 'Fe'];
// Padrão do laboratório (Priner; pedido do usuário, 2026-12-17): a tabela em duas partes, nesta ordem, no retorno e no certificado.
// B e Mg não fazem parte do padrão: só aparecem, no fim da 2ª parte, quando têm valor.
export const LAB_1 = ['C', 'Si', 'Mn', 'P', 'S', 'Cr', 'Mo', 'Ni', 'Al'];
export const LAB_2 = ['Co', 'Cu', 'Nb', 'Ti', 'V', 'W', 'Pb', 'Sn', 'Fe'];
export const LAB_FORA = ['B', 'Mg'];
export const LAB_TODOS = [...LAB_1, ...LAB_2, ...LAB_FORA];
// Número do texto do laboratório: "0,0090" → 0.009 · "<0,0010" → 0.001 · "ND" → null
export const numLab = t => { const s = String(t ?? '').replace(/\s/g, '').replace(/^[<>≤≥]/, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? +s : null; };
export const ehND = t => /^\s*n\.?\s*d\.?\s*$/i.test(String(t ?? ''));
// Valor como o laboratório escreveu ("0,0090", "ND"): analise = números (contas), analiseTexto = escrita do laudo (só vale se bater com o número)
export function valorLab(r, e) {
  const n = ((r && r.analise) || {})[e], t = ((r && r.analiseTexto) || {})[e];
  if (n == null || n === '') return ehND(t) ? 'ND' : '';
  return t && numLab(t) === +n ? t : String(n).replace('.', ',');
}

export const COL = {
  config: 'eng_config',
  ligas: 'eng_ligas',
  materiais: 'eng_materiais',
  retornos: 'eng_retornos',
  corridas: 'eng_corridas',
};

// "CF8 M", "cf8-m" → "CF8M" (para comparar nomes de liga)
export function normLiga(s) {
  return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function acharLiga(ligas, nome) {
  const n = normLiga(nome);
  if (!n) return null;
  return ligas.find(l => normLiga(l.nome) === n) ||
    ligas.find(l => (l.apelidos || []).some(a => normLiga(a) === n)) || null;
}

// Mesma liga? (considera apelidos: A-532 (FB) = FB = A-532, DF = DRF…)
export function mesmaLiga(ligas, a, b) {
  const la = acharLiga(ligas, a), lb = acharLiga(ligas, b);
  if (la && lb) return la.id === lb.id;
  return normLiga(a) === normLiga(b);
}

// Lista de tudo que entra no forno, com kg e teores.
// Retorno: só o Solicitado (r.kg) entra; a Recarga (r.recarga) fica fora da carga e da composição.
export function itensDaCarga(corrida, { materiais, retornosPorCodigo }) {
  const itens = [];
  for (const r of corrida.retornos || []) {
    const kg = +r.kg || 0;
    if (!r.codigo && !kg) continue;
    const ret = retornosPorCodigo.get(r.codigo);
    itens.push({ tipo: 'retorno', nome: r.codigo, kg, teores: (ret && ret.analise) || {}, semAnalise: !ret || !temAnalise(ret.analise) });
  }
  for (const m of corrida.manuais || []) {
    const kg = +m.kg || 0;
    if (!kg) continue;
    itens.push({ tipo: 'manual', nome: m.desc || (m.tipo === 'sucata' ? 'Sucata manual' : 'Retorno manual'), kg, teores: m.analise || {}, semAnalise: !temAnalise(m.analise) });
  }
  const qtd = corrida.materiais || {};
  for (const mat of materiais) {
    const kg = +qtd[mat.id] || 0;
    if (!kg) continue;
    itens.push({ tipo: mat.tipo, nome: mat.nome, mp: mat.mp, id: mat.id, kg, teores: mat.teores || {} });
  }
  return itens;
}

export function temAnalise(a) {
  return !!a && ELEMENTOS.some(e => a[e] != null && a[e] !== '');
}

export function calcular(corrida, ctx) {
  const itens = itensDaCarga(corrida, ctx);
  const carga = itens.reduce((s, i) => s + i.kg, 0);
  const estimado = {};
  for (const e of ELEMENTOS) {
    let soma = 0;
    for (const i of itens) soma += i.kg * (+i.teores[e] || 0);
    estimado[e] = carga ? soma / carga : 0;
  }
  return { itens, carga, estimado };
}

// 'baixo' | 'ok' | 'alto' | null (sem faixa para o elemento)
export function situacaoElemento(valor, faixa) {
  if (!faixa || valor == null || valor === '') return null;
  const [min, max] = faixa;
  const v = +valor;
  if (min != null && v < min - 1e-9) return 'baixo';
  if (max != null && max !== '' && v > max + 1e-9) return 'alto';
  return 'ok';
}

// Resume uma composição contra a norma: { foraDaNorma: ['C alto', ...] }
export function conferir(comp, liga) {
  const fora = [];
  if (!comp || !liga) return fora;
  for (const e of ELEMENTOS) {
    const f = liga.faixas && liga.faixas[e];
    if (!f) continue;
    const v = comp[e];
    if (v == null || v === '') continue;
    const s = situacaoElemento(v, f);
    if (s === 'baixo' || s === 'alto') fora.push(e + (s === 'baixo' ? ' baixo' : ' alto'));
  }
  return fora;
}

// Quanto uma linha de retorno da corrida tira do saldo: Solicitado (kg, entra no forno)
// + Recarga (separada pelo forneiro, NÃO entra no forno nem na composição).
export function baixaDoRetorno(u) {
  return (+(u && u.kg) || 0) + (+(u && u.recarga) || 0);
}

// Saldo de cada retorno.
// saldo = kg verificado − baixa trazida da planilha − (solicitado + recarga) das corridas do sistema
// (corridas importadas da planilha não contam, porque a baixa delas já veio na coluna "Utilizado")
export function saldos(retornos, corridas) {
  const mapa = new Map();
  for (const r of retornos) {
    mapa.set(r.codigo, { verificado: +r.kgVerificado || 0, baixaPlanilha: +r.baixaPlanilha || 0, usado: 0, usos: [] });
  }
  for (const c of corridas) {
    if (c.origem === 'planilha') continue;
    for (const u of c.retornos || []) {
      const baixa = baixaDoRetorno(u);
      if (!u.codigo || !baixa) continue;
      let s = mapa.get(u.codigo);
      if (!s) { s = { verificado: 0, baixaPlanilha: 0, usado: 0, usos: [], semCadastro: true }; mapa.set(u.codigo, s); }
      s.usado += baixa;
      s.usos.push({ corridaId: c.id, kg: +u.kg || 0, recarga: +u.recarga || 0, numero: numeroCorrida(c), data: c.data, fundidaEm: c.fundidaEm || '' });
    }
  }
  for (const s of mapa.values()) s.saldo = Math.round((s.verificado - s.baixaPlanilha - s.usado) * 10) / 10;
  return mapa;
}

export function numeroCorrida(c) {
  if (!c) return '';
  const ref = c.refratario != null && c.refratario !== '' ? c.refratario : '?';
  const an = c.anual != null && c.anual !== '' ? c.anual : '?';
  return `${ref} / ${an}`;
}

// Liga com sigla entre parênteses ("A-532 (FB)") usa só a sigla no código: 34-227-FB
export function siglaLiga(nome) {
  const m = /\(([^)]+)\)\s*$/.exec(String(nome || ''));
  return m ? m[1].trim() : String(nome || '').trim();
}
// Código do retorno = só refratário-anual ("17-280"): a liga já aparece ao lado (pedido do usuário, 2026-12-10).
// Uma corrida = um retorno: o código não leva mais a liga, para não haver "6-269" e "6-269-SFK".
export function codigoRetornoDaCorrida(c) {
  return `${c.refratario ?? ''}-${c.anual ?? ''}`.replace(/^-+|-+$/g, '');
}
// "15-278-SFK", "15 - 278" → "15-278"; código que não é de corrida → null
export const codigoBase = cod => { const m = String(cod || '').match(/^\s*(\d+)\s*-\s*(\d+)(?:\D.*)?$/); return m ? `${+m[1]}-${+m[2]}` : null; };

// Junta os retornos da mesma corrida num só, com o código sem a liga ("15-278-SFK" → "15-278").
// Toda corrida tem um retorno só (pedido do usuário, 2026-12-11): junta mesmo com ligas diferentes; a liga que fica é a
// da corrida com aquele refratário-anual (ou, sem ela, a do retorno que fica).
// Devolve { ops, troca } — ops para banco.emLote (retornos, corridas e certificados que apontavam para o código antigo).
export function planoUnificarRetornos({ retornos, corridas, certs = [], ligas, idSeguro, colCerts }) {
  const grupos = new Map();
  for (const r of retornos) { const b = codigoBase(r.codigo); if (b) (grupos.get(b) || grupos.set(b, []).get(b)).push(r); }
  const peso = r => (+r.kgVerificado ? 8 : 0) + (temAnalise(r.analise) ? 4 : 0) + (r.laudo ? 2 : 0) + (r.corridaId ? 1 : 0);
  const sem = o => { const x = { ...o }; delete x.id; delete x._em; delete x._por; return x; };
  const ops = [], troca = new Map();
  for (const [base, rs] of grupos) {
    if (rs.length === 1 && rs[0].codigo === base) continue;
    const ord = [...rs].sort((a, b) => (b.codigo === base) - (a.codigo === base) || peso(b) - peso(a));
    const m = sem(ord[0]);
    for (const o of ord.slice(1)) {
      if (!m.liga && o.liga) m.liga = o.liga;
      if (!(+m.kgVerificado) && +o.kgVerificado) m.kgVerificado = +o.kgVerificado;
      if (+o.baixaPlanilha > (+m.baixaPlanilha || 0)) m.baixaPlanilha = +o.baixaPlanilha;
      if (!temAnalise(m.analise) && temAnalise(o.analise)) { m.analise = o.analise; m.analiseTexto = o.analiseTexto || {}; if (o.relatorio) m.relatorio = o.relatorio; }
      if (!m.relatorio && o.relatorio) m.relatorio = o.relatorio;
      if (!m.laudo && o.laudo) m.laudo = o.laudo;
      if (!m.corridaId && o.corridaId) { m.corridaId = o.corridaId; m.corridaRef = o.corridaRef; }
      if (!m.certificadoAuto && o.certificadoAuto) m.certificadoAuto = o.certificadoAuto;
      if (o.obs && !String(m.obs || '').includes(o.obs)) m.obs = [m.obs, o.obs].filter(Boolean).join(' · ');
      if (o.origem === 'sistema') m.origem = 'sistema';
    }
    const cor = corridas.filter(c => !corridaPrevista(c) && codigoRetornoDaCorrida(c) === base)
      .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))[0];
    if (cor && cor.liga) m.liga = cor.liga;
    m.codigo = base;
    const id = idSeguro(base);
    ops.push({ col: COL.retornos, id, dados: m });
    rs.forEach(r => { if (r.id && r.id !== id) ops.push({ col: COL.retornos, id: r.id, apagar: true }); if (r.codigo !== base) troca.set(r.codigo, base); });
  }
  if (!troca.size) return { ops, troca };
  const t = c => troca.get(c) || c;
  for (const c of corridas) {
    const usa = (c.retornos || []).some(u => troca.has(u.codigo)) || troca.has(c.retornoGerado)
      || (c.controle && (troca.has(c.controle.retorno) || troca.has(c.controle.retornoGerado)));
    if (!usa) continue;
    const n = sem(c);
    n.retornos = (c.retornos || []).map(u => ({ ...u, codigo: t(u.codigo) }));
    if (c.retornoGerado) n.retornoGerado = t(c.retornoGerado);
    if (c.controle) n.controle = { ...c.controle, ...(c.controle.retorno ? { retorno: t(c.controle.retorno) } : {}), ...(c.controle.retornoGerado ? { retornoGerado: t(c.controle.retornoGerado) } : {}) };
    ops.push({ col: COL.corridas, id: c.id, dados: n });
  }
  for (const k of certs) if (troca.has(k.retorno)) ops.push({ col: colCerts, id: k.id, dados: { ...sem(k), retorno: t(k.retorno) } });
  return { ops, troca };
}

// Ano da corrida: o da data ou, na prevista sem data, o gravado em "ano"
export const anoCorrida = c => String((c && c.data) || '').slice(0, 4) || (c && c.ano ? String(c.ano) : '');
// Corrida prevista (reservada para o pedido: número e OPs, sem carga ainda). Não gera retorno, não entra
// nas amostras do dia nem no consumo; vira corrida normal quando a carga é lançada.
export const corridaPrevista = c => !!c && c.origem !== 'planilha' && !(+c.carga > 0);

export function idCorrida(c) {
  const ano = anoCorrida(c) || String(new Date().getFullYear());
  return `${ano}-${String(c.anual).padStart(3, '0')}`;
}
// O id é o do nº com que a corrida nasceu; se o nº for trocado depois, o id fica. Por isso "já existe?" olha o nº
// atual (ano + nº anual), não o id; as importadas da planilha não contam (o nº anual delas é deduzido).
export const corridaComNumero = (corridas, ano, anual, menosId) =>
  corridas.find(c => c.id !== menosId && c.origem !== 'planilha' && anoCorrida(c) === String(ano) && +c.anual === +anual) || null;
// Id para uma corrida nova: "2026-285" ou, se esse id ficou com uma corrida que trocou de nº, "2026-285-2"…
export function idLivre(c, corridas) {
  const base = idCorrida(c), tem = id => corridas.some(x => x.id === id);
  let id = base;
  for (let k = 2; tem(id); k++) id = `${base}-${k}`;
  return id;
}

// Situação da corrida para a lista
export function statusCorrida(c, liga, retornoGerado) {
  const real = retornoGerado && temAnalise(retornoGerado.analise) ? retornoGerado.analise : (temAnalise(c.real) ? c.real : null);   // o retorno (PDF do laboratório) vem primeiro
  // Corridas antigas da planilha: só mostramos a análise do retorno, sem julgar dentro/fora
  if (c.origem === 'planilha' && !temAnalise(c.real)) {
    return { cod: 'historico', texto: 'Histórico', cls: 'neutro', real, fora: conferir(real, liga) };
  }
  if (!real && corridaPrevista(c)) return { cod: 'prevista', texto: 'Prevista', cls: 'neutro', real: null, fora: [] };
  if (!real) return { cod: 'aguardando', texto: 'Aguardando análise', cls: 'alerta', real: null, fora: [] };
  const fora = conferir(real, liga);
  return fora.length
    ? { cod: 'fora', texto: 'Fora da norma', cls: 'erro', real, fora }
    : { cod: 'ok', texto: 'Dentro da norma', cls: 'ok', real, fora };
}

// Lista as OPs escritas de qualquer jeito: "OP:3216--", "op 1396 / 1397" → ["3216"], ["1396","1397"]
export function lerOps(texto) {
  return (String(texto == null ? '' : texto).match(/\d{3,}/g) || []).filter((v, i, a) => a.indexOf(v) === i);
}
