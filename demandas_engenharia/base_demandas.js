// =====================================================================
//  demandas_engenharia/base_demandas.js — base do módulo Demandas da Engenharia
//  Uma tela só, demandas/: quadro como o Trello (colunas = status) e o botão
//  "Relatório da semana" (relatorio.js). Carrega os dados, confere o acesso
//  (tela "demandas") e guarda os ajudantes comuns: status, semana e a janela
//  da demanda.
//
//  Pedido do usuário (2026-12-09): simples. O cartão mostra só o que o PCP
//  mostra (OP, Pedido, Cliente, Código, Descrição, Qtd, Liga), sem data de entrega.
//
//  Demanda (coleção eng_demandas):
//   { origem: 'pcp' | 'interna', titulo (só a interna), status, observacao,
//     andamentos: [{ data, texto, auto, por }], concluidoEm, criadoEm,
//     pcp: { chave, op, pedido, cliente, codigo, descricao, qtd, liga }, foraDoPcp }
//  As do PCP entram pela colagem da tabela do PCP (pcp.js); as internas (layout,
//  melhorias…) são criadas aqui. "O que foi feito" (andamentos sem auto) vai para o relatório.
// =====================================================================
import * as banco from '../comum/banco.js?v=2.1.2';
import { montar, aviso, janela, esc, fmtData, hoje, podeEditar, podeVer, semAcesso, endereco, modoLeitura } from '../comum/casca.js?v=2.1.2';

export const COL = { demandas: 'eng_demandas', semanas: 'eng_demandas_semanas' };
export const TELA = 'demandas';

// Status (aparece no cartão; a concluída sai das colunas e fica só no status)
export const STATUS = [
  { id: 'a_fazer', nome: 'A fazer', cls: 'neutro' },
  { id: 'andamento', nome: 'Em andamento', cls: 'info' },
  { id: 'concluido', nome: 'Concluído', cls: 'ok' },
];
// status de versões anteriores: 'planejado' → A fazer, 'aguardando' → Em andamento
export const statusDe = d => (STATUS.some(s => s.id === d.status) ? d.status : d.status === 'aguardando' ? 'andamento' : 'a_fazer');
export const nomeStatus = id => (STATUS.find(s => s.id === id) || { nome: id === 'aguardando' ? 'Aguardando' : id === 'planejado' ? 'Planejado' : 'A fazer' }).nome;
export const tagStatus = d => { const s = STATUS.find(x => x.id === statusDe(d)); return `<span class="tag ${s.cls}">${s.nome}</span>`; };

// Colunas do quadro = para quando. d.semana = id da semana escolhida ('2026-W50'); sem = sem data prevista.
// Semana que já passou e não foi concluída fica em "Esta semana" (veio da semana passada);
// "Semana que vem" vira "Esta semana" sozinha quando a semana vira.
export const QUANDO = [
  { id: 'sem', nome: 'Demandas', dica: 'Tudo o que temos para fazer, sem data prevista' },
  { id: 'esta', nome: 'Esta semana' },
  { id: 'proxima', nome: 'Semana que vem' },
];
export const nomeQuando = id => ({ sem: 'Sem data prevista', esta: 'Esta semana', proxima: 'Semana que vem' })[id];
export function quandoDe(d) {
  if (!d.semana) return 'sem';
  return d.semana <= semanaDe().id ? 'esta' : 'proxima';
}
export const atrasadaDe = d => !!d.semana && d.semana < semanaDe().id && statusDe(d) !== 'concluido';
// grava o "para quando" (id da semana certa)
export function aplicarQuando(d, q) {
  if (q === 'sem') delete d.semana;
  else if (q === 'esta') d.semana = semanaDe().id;
  else d.semana = semanaDe(somarDias(semanaDe().ini, 7)).id;
  return d;
}

export const S = { demandas: [], semanas: [], chegou: {} };
export let C = null;
export let ED = true;
export const url = (tela, params) => endereco('demandas_engenharia/' + tela, params);

// ---------------------------------------------------------------------
// Início da tela (mesmo jeito dos outros módulos)
// ---------------------------------------------------------------------
let desenhar = null, desenhado = false, atualizarTela = null;
export const aoMudarDados = fn => { atualizarTela = fn; };

export async function iniciarTela({ ativo, trilha, desenhar: d }) {
  await montar({ ativo, trilha });
  C = document.getElementById('conteudo');
  ED = podeEditar(TELA);
  if (!podeVer(TELA)) { semAcesso(C); return false; }
  modoLeitura(!ED);
  C.innerHTML = '<div class="vazio">Carregando dados…</div>';
  desenhar = d;
  const erro = e => { C.innerHTML = `<div class="faixa verm">${e && /permission/i.test(e.code || e.message || '') ? 'Seu usuário não tem permissão para ver as demandas. Peça para a Engenharia liberar em Usuários e acessos.' : 'Erro ao ler o banco: ' + esc(e && (e.message || e.code))}</div>`; };
  banco.ouvirColecao(COL.demandas, l => { S.demandas = l; chegou('demandas'); }, erro);
  banco.ouvirColecao(COL.semanas, l => { S.semanas = l; chegou('semanas'); }, erro);
  return true;
}
function chegou(nome) {
  S.chegou[nome] = true;
  if (!S.chegou.demandas || !S.chegou.semanas) return;
  if (!desenhado) { desenhado = true; desenhar(); }
  else if (atualizarTela) atualizarTela();
}

// ---------------------------------------------------------------------
// Semana (segunda a domingo; nº da semana pela ISO 8601)
// ---------------------------------------------------------------------
const paraIso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const deIso = s => { const [a, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(a, m - 1, d); };
export const somarDias = (iso, n) => { const d = deIso(iso); d.setDate(d.getDate() + n); return paraIso(d); };
export function semanaDe(iso = hoje()) {
  const d = deIso(iso);
  const seg = new Date(d); seg.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const qui = new Date(seg); qui.setDate(seg.getDate() + 3);
  // a semana é do ano em que cai a quinta-feira; a semana 1 tem a 1ª quinta do ano
  const numSem = Math.floor(Math.round((qui - new Date(qui.getFullYear(), 0, 1)) / 864e5) / 7) + 1;
  const ini = paraIso(seg);
  return { id: qui.getFullYear() + '-W' + String(numSem).padStart(2, '0'), ano: qui.getFullYear(), num: numSem, ini, fim: somarDias(ini, 6) };
}
export const naSemana = (iso, sem) => !!iso && iso.slice(0, 10) >= sem.ini && iso.slice(0, 10) <= sem.fim;
export const dm = iso => (iso ? fmtData(iso).slice(0, 5) : '');
export const textoSemana = sem => `Semana ${sem.num} · ${fmtData(sem.ini).slice(0, 5)} a ${fmtData(sem.fim)}`;

// ---------------------------------------------------------------------
// Ajudantes da demanda
// ---------------------------------------------------------------------
export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const tituloDe = d => d.titulo || (d.pcp && d.pcp.descricao) || '(sem título)';
// as colunas da foto do PCP: OP, Pedido, Cliente, Código, Descrição, Qtd, Liga (interna: só a descrição)
export const camposPcp = d => {
  const p = (d.origem === 'pcp' && d.pcp) || {};
  return { op: p.op || '', pedido: p.pedido || '', cliente: p.cliente || '', codigo: p.codigo || '', descricao: tituloDe(d), qtd: p.qtd || '', liga: p.liga || '' };
};
export const feitosNa = (d, sem) => (d.andamentos || []).filter(a => !a.auto && (!sem || naSemana(a.data, sem)))
  .sort((a, b) => String(a.data).localeCompare(String(b.data)));
const quem = () => { const u = banco.usuario(); return u ? u.email : ''; };

// Troca o status (grava no andamento, para o relatório saber quando mudou)
export function aplicarStatus(d, novo) {
  if (!novo || novo === d.status) return d;
  const antes = d.status;
  d.status = novo;
  d.andamentos = d.andamentos || [];
  d.andamentos.push({ data: hoje(), texto: (antes ? nomeStatus(antes) + ' → ' : '') + nomeStatus(novo), auto: true, por: quem() });
  if (novo === 'concluido') d.concluidoEm = hoje(); else delete d.concluidoEm;
  return d;
}
export function gravar(d) {
  const dados = { ...d }; delete dados.id;
  return banco.salvar(COL.demandas, d.id, dados).catch(e => { console.error(e); aviso('Não consegui salvar (' + e.message + ').', 'erro'); });
}
export const clone = o => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------------
// Janela da demanda: os dados do PCP (só ver), para quando, status, observação e o que foi feito.
// Interna: "Demanda" (o texto) a mais. novaQuando = coluna onde o "+" foi clicado.
// ---------------------------------------------------------------------
export function abrirDemanda(existente, novaQuando = 'sem') {
  const d = existente ? clone(existente) : { id: uid(), origem: 'interna', titulo: '', status: 'a_fazer', observacao: '', andamentos: [], criadoEm: hoje() };
  if (!existente) aplicarQuando(d, novaQuando);
  const statusOriginal = existente ? statusDe(existente) : null;
  const andamentos = (d.andamentos || []).slice();
  const pcp = d.origem === 'pcp' && d.pcp;
  const c = camposPcp(d);
  const listaAnd = () => andamentos.map((a, i) => ({ a, i })).filter(x => !x.a.auto)
    .sort((x, y) => String(y.a.data).localeCompare(String(x.a.data)) || y.i - x.i)
    .map(({ a, i }) => `<li><b>${esc(dm(a.data))}</b> <span>${esc(a.texto)}</span>${ED ? `<button class="botao-ic peq" data-tirar="${i}" title="Tirar">×</button>` : ''}</li>`).join('')
    || '<li class="mut">Nada registrado ainda.</li>';
  const q = quandoDe(d), st = statusDe(d);
  janela({
    titulo: existente ? tituloDe(d) : 'Nova demanda', soLeitura: !ED,
    html: `
      ${pcp ? `<table class="dem-pcp-tab"><tr><th>OP</th><th>Pedido</th><th>Cliente</th><th>Código</th><th>Qtd</th><th>Liga</th></tr>
          <tr><td>${esc(c.op || '-')}</td><td>${esc(c.pedido)}</td><td>${esc(c.cliente)}</td><td>${esc(c.codigo)}</td><td>${esc(c.qtd)}</td><td>${esc(c.liga)}</td></tr></table>
          ${d.foraDoPcp ? '<p class="mut" style="margin:6px 0 0">Esta demanda não está mais na lista do PCP.</p>' : ''}`
        : `<label class="campo">Demanda<input class="ent" id="dTitulo" value="${esc(d.titulo || '')}" placeholder="Ex.: Layout novo da moldagem"></label>`}
      <div class="dem-linha">
        <label class="campo">Para quando<select class="ent" id="dQuando">${QUANDO.map(x => `<option value="${x.id}" ${q === x.id ? 'selected' : ''}>${nomeQuando(x.id)}</option>`).join('')}</select></label>
        <label class="campo">Status<select class="ent" id="dStatus">${STATUS.map(s => `<option value="${s.id}" ${st === s.id ? 'selected' : ''}>${s.nome}</option>`).join('')}</select></label>
      </div>
      ${atrasadaDe(d) ? '<p class="dem-veio">Veio da semana passada (não foi concluída).</p>' : ''}
      <label class="campo" style="margin-top:12px">Observação<input class="ent" id="dObs" value="${esc(d.observacao || '')}" placeholder="Ex.: aguardando desenho do cliente"></label>
      <div class="dem-and">
        <div class="h">O que foi feito</div>
        ${ED ? `<div class="dem-and-novo"><input class="ent" id="aTexto" placeholder="Ex.: desenho da caixa de macho pronto"><button class="btn" id="aAdd">Registrar</button></div>` : ''}
        <ul id="aLista">${listaAnd()}</ul>
      </div>`,
    aoAbrir: el => {
      const pintar = () => { el.querySelector('#aLista').innerHTML = listaAnd(); };
      const registrar = () => {
        const t = el.querySelector('#aTexto');
        if (!t.value.trim()) { t.focus(); return; }
        andamentos.push({ data: hoje(), texto: t.value.trim(), por: quem() });
        t.value = ''; pintar(); t.focus();
      };
      const add = el.querySelector('#aAdd'); if (add) add.onclick = registrar;
      const tx = el.querySelector('#aTexto'); if (tx) tx.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); registrar(); } };
      el.querySelector('#aLista').onclick = e => { const b = e.target.closest('[data-tirar]'); if (b) { andamentos.splice(+b.dataset.tirar, 1); pintar(); } };
    },
    botoes: [
      ...(existente ? [{ texto: 'Excluir', cls: 'perigo', esquerda: true, acao: async () => {
        const msg = d.origem === 'pcp' && !d.foraDoPcp
          ? 'Excluir esta demanda? Ela ainda está no PCP e volta na próxima colagem. Para tirar da frente, prefira passar para Concluído.'
          : 'Excluir esta demanda?';
        if (!confirm(msg)) return false;
        await banco.apagar(COL.demandas, d.id).catch(e => aviso('Não consegui excluir (' + e.message + ').', 'erro'));
        aviso('Demanda excluída.');
      } }] : []),
      { texto: 'Cancelar' },
      { texto: 'Salvar', cls: 'pri', acao: el => {
        const tit = el.querySelector('#dTitulo');
        if (tit) { d.titulo = tit.value.trim(); if (!d.titulo) { aviso('Escreva a demanda.', 'erro'); tit.focus(); return false; } }
        const pend = el.querySelector('#aTexto');
        if (pend && pend.value.trim()) andamentos.push({ data: hoje(), texto: pend.value.trim(), por: quem() });
        d.observacao = el.querySelector('#dObs').value.trim();
        d.andamentos = andamentos;
        delete d.planejadaPara; delete d.prazo;
        const nq = el.querySelector('#dQuando').value;
        if (nq !== q) aplicarQuando(d, nq);           // mesma coluna: não mexe (a que veio da semana passada continua marcada)
        const novo = el.querySelector('#dStatus').value;
        if (existente) { d.status = statusOriginal; if (statusOriginal !== novo) aplicarStatus(d, novo); }
        else { d.status = novo; if (novo === 'concluido') d.concluidoEm = hoje(); }
        gravar(d);
        aviso(existente ? 'Demanda salva.' : 'Demanda criada.');
      } },
    ],
  });
}
