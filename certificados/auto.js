// =====================================================================
//  certificados/auto.js — vínculo certificado ↔ retorno e certificado
//  automático (sem tela). Usado pelos Certificados e pelo Cálculo de Liga.
//  - O certificado segue a análise do retorno (só nesse sentido).
//  - Todo retorno com análise (menos os importados da planilha) ganha um
//    certificado: corrida, material e análise; cliente e produtos em branco.
//    O retorno guarda "certificadoAuto" para não criar de novo (nem se o
//    certificado for excluído).
// =====================================================================
import { COL, acharLiga, temAnalise } from '../calculo_liga/calculo.js?v=2.1.29';
import { DEF, FIXED, QALL, SEC_AFTER_Q, clone, hojeBR, abaFrom, shiftNum } from './folha_certificado.js?v=2.1.29';

export const COL_CERTS = 'eng_certificados';
const fmtQ = v => (v == null || v === '' ? '' : String(v).replace('.', ','));
export function quimicaDe(valores) {
  const q = {};
  for (const e of QALL) if (valores && valores[e] != null && valores[e] !== '') q[e] = fmtQ(valores[e]);
  return q;
}

// "48-242", "CORRIDA 48 - 242", "48/242" → "48-242" ("" se não achar)
export function parCorrida(texto) {
  const m = /(\d+)\s*[-/]\s*(\d+)/.exec(String(texto || ''));
  return m ? `${+m[1]}-${+m[2]}` : '';
}

// Retorno que o certificado segue: o escolhido (cert.retorno); senão o gerado pela corrida ligada;
// senão o retorno com o mesmo nº de corrida ("48-242" → retorno "48-242" ou "48-242-CF8"). '-' = sem vínculo.
// Retorno escolhido que não existe mais (excluído, código trocado): procura pela corrida / pelo número, para não ficar preso ao antigo.
export function codigoRetornoDoCert(c, { corridas = [], retornos = [] }) {
  if (c.retorno === '-') return '';
  if (c.retorno && retornos.some(x => x.codigo === c.retorno)) return c.retorno;
  const cor = c.corridaId && corridas.find(x => x.id === c.corridaId);
  if (cor && cor.retornoGerado) return cor.retornoGerado;
  const par = parCorrida(c.corrida);
  if (!par) return '';
  const r = retornos.find(x => parCorrida(x.codigo) === par && /^\s*\d+\s*-\s*\d+(\s*-|\s*$)/.test(x.codigo));
  return r ? r.codigo : (c.retorno || '');
}

// ---- Um certificado por corrida (pedido do usuário, 2026-12-17: não duplicar certificado com o mesmo código) ----
// Nº da corrida do certificado: "CORRIDA 48 - 242" → "48-242"; outro texto ("33-229 / 34-230") fica inteiro
const textoChave = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
export function chaveCorrida(texto) {
  return /^\D*\d+\s*[-/]\s*\d+\s*$/.test(String(texto || '')) ? parCorrida(texto) : textoChave(texto);
}
// Mesma corrida? Mesmo número, a não ser que estejam ligados a corridas diferentes do sistema (nº repetido em outro refratário)
export function mesmaCorrida(a, b) {
  const k = chaveCorrida(a.corrida);
  return !!k && k === chaveCorrida(b.corrida) && !(a.corridaId && b.corridaId && a.corridaId !== b.corridaId);
}
// Nome (aba) que nenhum outro certificado usa: "CORRIDA 48-242" ou "CORRIDA 48-242 (2)"…
export function nomeLivre(aba, certs, id) {
  const usados = new Set(certs.filter(c => c.id !== id).map(c => textoChave(c.aba)));
  if (!textoChave(aba) || !usados.has(textoChave(aba))) return aba;
  let k = 2;
  while (usados.has(textoChave(`${aba} (${k})`))) k++;
  return `${aba} (${k})`;
}
// Certificado automático em que ninguém mexeu (sem cliente, nº, produtos…): pode sair sem perder nada
export function certIntocado(c, corridas = []) {
  if (!c.criadoDoRetorno || c.abaAuto === false) return false;
  if (['certNo', 'cliente', 'pedido', 'referencia', 'nfe', 'obs', 'opsBusca', 'ligaRef'].some(k => String(c[k] || '').trim())) return false;
  if (Object.keys(c.quimicaManual || {}).length) return false;
  if ((c.produtos || []).length > 1 || (c.produtos || []).some(p => String(p.titulo || '').trim() || (p.linhas || []).some(l => !/^\s*(Item:|Quantidade\(s\):)?\s*$/.test(l)))) return false;
  const cor = c.corridaId && corridas.find(x => x.id === c.corridaId);
  const nums = s => (String(s || '').match(/[0-9A-Za-z]+/g) || []).join(' ');
  const daCorrida = (texto, lista) => !nums(texto) || (!!cor && nums(texto) === nums((lista || []).join(' ')));
  return daCorrida(c.opLiga, cor && cor.ops) && daCorrida(c.opsItens, cor && cor.opsProdutos);
}
// Repetidos para tirar: os intocados que têm outro certificado com o mesmo nome e a mesma corrida (fica o preenchido ou o mais antigo)
export function repetidosEmBranco(certs, corridas) {
  const vazio = new Map(certs.map(c => [c.id, certIntocado(c, corridas)]));
  const antes = (a, b) => (+a.ordem || 0) - (+b.ordem || 0) || (a.id < b.id ? -1 : 1);
  return certs.filter(c => vazio.get(c.id) && certs.some(o => o.id !== c.id && textoChave(o.aba) === textoChave(c.aba) && mesmaCorrida(o, c)
    && (!vazio.get(o.id) || antes(o, c) < 0)));
}
// Certificados que seguem o retorno
export const certsDoRetorno = (codigo, dados) => (dados.certs || []).filter(c => codigoRetornoDoCert(c, dados) === codigo);
// Leva a análise (nova ou apagada) do retorno para os certificados que o seguem, menos o que foi mudado à mão neles. Devolve ops de banco.emLote.
export function opsAnaliseNosCerts(codigo, analise, dados, banco) {
  const alvo = quimicaDe(analise), u = banco.usuario(), ops = [];
  for (const c of certsDoRetorno(codigo, dados)) {
    const man = c.quimicaManual || {}, q = { ...(c.quimica || {}) };
    let mudou = false;
    for (const e of QALL) {
      if (man[e] || (q[e] ?? '') === (alvo[e] ?? '')) continue;
      if (alvo[e]) q[e] = alvo[e]; else delete q[e];
      mudou = true;
    }
    if (!mudou) continue;
    Object.assign(c, { quimica: q, alteradoEm: Date.now(), alteradoPor: u && banco.modo() === 'firebase' ? u.email : '' });
    ops.push({ col: COL_CERTS, id: c.id, dados: semMetaCert(c) });
  }
  return ops;
}
export const semMetaCert = c => { const x = { ...c }; delete x.id; delete x._em; delete x._por; return x; };

// Certificado novo a partir do retorno (textos fixos do certificado mais recente, como no "Novo certificado")
function certificadoDoRetorno(r, { certs, ligas, corridas }) {
  const c = clone(DEF);
  const L = certs.slice().sort((a, b) => (b.ordem || 0) - (a.ordem || 0))[0];
  if (L) {
    FIXED.forEach(k => { if (L[k] !== undefined) c[k] = clone(L[k]); });
    if (L.mostrarQuimica === false && /^\s*\d+\s*[—–-]/.test(c.tituloQuimica || '')) SEC_AFTER_Q.forEach(k => { c[k] = shiftNum(c[k], +1); });
  }
  const corrida = parCorrida(r.codigo) || r.codigo;
  const liga = acharLiga(ligas, r.liga);
  const cor = r.corridaId && corridas.find(x => x.id === r.corridaId);
  const ordem = Math.max(Date.now(), certs.reduce((m, x) => Math.max(m, +x.ordem || 0), 0) + 1);
  return Object.assign(c, {
    id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), ordem,
    corrida, aba: nomeLivre(abaFrom(corrida), certs), abaAuto: true, material: liga ? liga.nome : (r.liga || ''),
    opLiga: cor && (cor.ops || []).length ? cor.ops.join(' - ') : '',
    opsItens: cor && (cor.opsProdutos || []).length ? cor.opsProdutos.join(' / ') : '',   // OPs dos produtos da corrida
    produtos: [{ titulo: '', linhas: ['Item: ', 'Quantidade(s): '] }],
    dataEmissao: hojeBR(), dataAprovacao: hojeBR(),
    quimica: quimicaDe(r.analise), quimicaManual: {}, retorno: r.codigo, corridaId: cor ? cor.id : '',
    criadoDoRetorno: r.codigo,
  });
}

const criando = new Set();   // retornos com certificado sendo criado agora (dois cliques seguidos)
// Retornos com análise que nenhum certificado segue (para o botão "Retornos sem certificado": todos, até os da planilha)
export function retornosSemCertificado(dados) {
  const { retornos = [], certs = [] } = dados;
  const seguidos = new Set(certs.map(c => codigoRetornoDoCert(c, dados)).filter(Boolean));
  const porChave = new Map();
  for (const c of certs) { const k = chaveCorrida(c.corrida); if (k) (porChave.get(k) || porChave.set(k, []).get(k)).push(c); }
  const temDaCorrida = r => { const p = { corrida: parCorrida(r.codigo) || r.codigo, corridaId: r.corridaId }; return (porChave.get(chaveCorrida(p.corrida)) || []).some(c => mesmaCorrida(c, p)); };
  return retornos.filter(r => r.codigo && temAnalise(r.analise) && !seguidos.has(r.codigo) && !temDaCorrida(r) && !criando.has(r.codigo));
}
// Cria sozinho os que faltam: menos os da planilha e os que já tiveram certificado (excluído depois).
// dados = { retornos, certs, corridas, ligas }; banco = módulo comum/banco.js. Devolve os certificados criados.
export function criarCertificadosAuto(dados, banco) {
  return criarCertificadosDe(retornosSemCertificado(dados).filter(r => r.origem !== 'planilha' && !r.certificadoAuto), dados, banco);
}
// Cria um certificado para cada retorno da lista
export async function criarCertificadosDe(faltam, dados, banco) {
  const criados = [];
  const todos = (dados.certs || []).slice();
  for (const r of faltam) {
    if (criando.has(r.codigo)) continue;
    criando.add(r.codigo);
    try {
      const c = certificadoDoRetorno(r, { ...dados, certs: todos });
      // id pelo código do retorno: duas abas (ou dois computadores) criando ao mesmo tempo gravam o mesmo certificado, não dois
      const idFixo = 'ret-' + banco.idSeguro(r.codigo);
      const ja = await banco.lerDoc(COL_CERTS, idFixo);
      if (ja && mesmaCorrida(ja, c)) continue;
      if (!ja) c.id = idFixo;
      const u = banco.usuario();
      c.alteradoEm = Date.now(); c.alteradoPor = u && banco.modo() === 'firebase' ? u.email : '';
      const ret = { ...r }; delete ret.id; delete ret._em; delete ret._por;
      await banco.emLote([
        { col: COL_CERTS, id: c.id, dados: semMetaCert(c) },
        { col: COL.retornos, id: r.id || banco.idSeguro(r.codigo), dados: { ...ret, certificadoAuto: c.id } },
      ]);
      todos.push(c); criados.push(c);
    } catch (e) {
      e.message = `retorno ${r.codigo}: ${e.message}`;
      throw e;
    } finally { criando.delete(r.codigo); }
  }
  return criados;
}
