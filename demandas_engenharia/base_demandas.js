// =====================================================================
//  demandas_engenharia/base_demandas.js — base do módulo Demandas da Engenharia
//  Telas: demandas/ (quadro com status) e relatorio_semanal/ (o que foi feito
//  na semana + planejamento da próxima). Carrega os dados, confere o acesso
//  (tela "demandas") e guarda os ajudantes comuns: status, semanas, a janela
//  da demanda e o registro do andamento.
//
//  Demanda (coleção eng_demandas):
//   { origem: 'pcp' | 'interna', titulo, tipo, status, responsavel, previsao, prazo,
//     progresso (0–100, opcional), planejadaPara ('2026-W51'), observacao,
//     andamentos: [{ data, texto, auto, por }], concluidoEm, criadoEm,
//     pcp: { chave, op, pedido, cliente, codigo, descricao, qtd, liga }, foraDoPcp }
//  As do PCP entram pela colagem da tabela do PCP · Monitor (pcp.js); as internas
//  (layout, melhorias, apoio…) são criadas aqui. O andamento é o que se fez em cada
//  dia: é ele que monta o "o que fizemos" do relatório (trabalho feito em partes).
// =====================================================================
import * as banco from '../comum/banco.js?v=2.1.0';
import { montar, aviso, janela, esc, num, fmtData, hoje, podeEditar, podeVer, semAcesso, endereco, modoLeitura } from '../comum/casca.js?v=2.1.0';

export const COL = { demandas: 'eng_demandas', semanas: 'eng_demandas_semanas' };
export const TELA = 'demandas';

export const STATUS = [
  { id: 'a_fazer', nome: 'A fazer', cls: 'neutro' },
  { id: 'andamento', nome: 'Em andamento', cls: 'info' },
  { id: 'aguardando', nome: 'Aguardando', cls: 'alerta' },
  { id: 'concluido', nome: 'Concluído', cls: 'ok' },
];
export const nomeStatus = id => (STATUS.find(s => s.id === id) || STATUS[0]).nome;
export const tagStatus = id => { const s = STATUS.find(x => x.id === id) || STATUS[0]; return `<span class="tag ${s.cls}">${s.nome}</span>`; };
export const TIPOS = ['Pedido (PCP)', 'Desenvolvimento', 'Projeto', 'Layout / fábrica', 'Melhoria', 'Apoio à produção', 'Outro'];

export const S = { demandas: [], semanas: [], chegou: {} };
export let C = null;
export let ED = true;
export const url = (tela, params) => endereco('demandas_engenharia/' + tela, params);

// ---------------------------------------------------------------------
// Início de cada tela (mesmo jeito dos outros módulos)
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
// Datas e semanas (segunda a domingo; nº da semana pela ISO 8601)
// ---------------------------------------------------------------------
const paraIso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const deIso = s => { const [a, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(a, m - 1, d); };
export const somarDias = (iso, n) => { const d = deIso(iso); d.setDate(d.getDate() + n); return paraIso(d); };
export function semanaDe(iso = hoje()) {
  const d = deIso(iso);
  const seg = new Date(d); seg.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const qui = new Date(seg); qui.setDate(seg.getDate() + 3);
  // a semana é do ano em que cai a quinta-feira; a semana 1 tem a 1ª quinta do ano
  const diaDoAno = Math.round((qui - new Date(qui.getFullYear(), 0, 1)) / 864e5);
  const numSem = Math.floor(diaDoAno / 7) + 1;
  const ini = paraIso(seg);
  return { id: qui.getFullYear() + '-W' + String(numSem).padStart(2, '0'), ano: qui.getFullYear(), num: numSem, ini, fim: somarDias(ini, 6) };
}
// '2026-W50' → semana; inválido → semana atual
export function semanaPorId(id) {
  const m = String(id || '').match(/^(\d{4})-W(\d{1,2})$/);
  if (!m) return semanaDe();
  const jan4 = new Date(+m[1], 0, 4);
  const seg1 = new Date(jan4); seg1.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7));
  seg1.setDate(seg1.getDate() + (+m[2] - 1) * 7);
  return semanaDe(paraIso(seg1));
}
export const proximaSemana = (sem = semanaDe()) => semanaDe(somarDias(sem.ini, 7));
export const naSemana = (iso, sem) => !!iso && iso.slice(0, 10) >= sem.ini && iso.slice(0, 10) <= sem.fim;
export const dm = iso => (iso ? fmtData(iso).slice(0, 5) : '');
export const textoSemana = sem => `Semana ${sem.num} · ${fmtData(sem.ini).slice(0, 5)} a ${fmtData(sem.fim)}`;

// ---------------------------------------------------------------------
// Ajudantes da demanda
// ---------------------------------------------------------------------
export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const aberta = d => d.status !== 'concluido';
export const tituloDe = d => d.titulo || (d.pcp && d.pcp.descricao) || '(sem título)';
// linha de baixo: de onde veio (PCP: pedido, cliente, código)
export function origemDe(d) {
  if (d.origem !== 'pcp' || !d.pcp) return d.tipo || 'Interna';
  const p = d.pcp;
  return ['Ped. ' + (p.pedido || '—'), p.op ? 'OP ' + p.op : '', p.cliente, p.codigo, p.liga].filter(Boolean).join(' · ');
}
export const vencida = d => aberta(d) && !!d.prazo && d.prazo < hoje();
export const atrasada = d => aberta(d) && !!d.previsao && d.previsao < hoje();
export const responsaveis = () => [...new Set(S.demandas.map(d => (d.responsavel || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
export const ultimoAndamento = d => (d.andamentos || []).filter(a => !a.auto).slice().sort((a, b) => String(b.data).localeCompare(String(a.data)))[0] || null;
const quem = () => { const u = banco.usuario(); return u ? u.email : ''; };

// Troca o status (grava no andamento, para o relatório saber quando mudou)
export function aplicarStatus(d, novo) {
  if (!novo || novo === d.status) return d;
  const antes = d.status;
  d.status = novo;
  d.andamentos = d.andamentos || [];
  d.andamentos.push({ data: hoje(), texto: (antes ? nomeStatus(antes) + ' → ' : '') + nomeStatus(novo), auto: true, por: quem() });
  if (novo === 'concluido') { d.concluidoEm = hoje(); if (d.progresso != null) d.progresso = 100; }
  else delete d.concluidoEm;
  return d;
}
export function gravar(d) {
  const dados = { ...d }; delete dados.id;
  return banco.salvar(COL.demandas, d.id, dados).catch(e => { console.error(e); aviso('Não consegui salvar (' + e.message + ').', 'erro'); });
}
export const clone = o => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------------
// Janela da demanda (nova ou existente): dados, status e andamento
// ---------------------------------------------------------------------
export function abrirDemanda(existente) {
  const d = existente ? clone(existente) : {
    id: uid(), origem: 'interna', titulo: '', tipo: 'Desenvolvimento', status: 'a_fazer', responsavel: '', previsao: '', prazo: '',
    observacao: '', andamentos: [], criadoEm: hoje(),
  };
  const statusOriginal = existente ? existente.status : null;
  const andamentos = (d.andamentos || []).slice();
  const prox = proximaSemana();
  const pcp = d.origem === 'pcp' && d.pcp;
  const listaAnd = () => andamentos.map((a, i) => ({ a, i })).sort((x, y) => String(y.a.data).localeCompare(String(x.a.data)) || y.i - x.i)
    .map(({ a, i }) => `<li class="${a.auto ? 'auto' : ''}"><b>${esc(dm(a.data))}</b> <span>${esc(a.texto)}</span>${ED && !a.auto ? `<button class="botao-ic peq" data-tirar="${i}" title="Tirar">×</button>` : ''}</li>`).join('')
    || '<li class="mut">Nada registrado ainda.</li>';
  const ops = STATUS.map(s => `<option value="${s.id}" ${d.status === s.id ? 'selected' : ''}>${s.nome}</option>`).join('');
  janela({
    titulo: existente ? tituloDe(d) : 'Nova demanda', larga: true, soLeitura: !ED,
    html: `
      ${pcp ? `<div class="dem-pcp">
          <span class="pilula lar">PCP</span>
          <div><b>${esc(pcp.descricao || '')}</b><small>${esc(origemDe(d))}${pcp.qtd ? ' · Qtd ' + esc(pcp.qtd) : ''}${d.prazo ? ' · Prazo ' + esc(fmtData(d.prazo)) : ''}</small></div>
          ${d.foraDoPcp ? '<span class="tag alerta">Saiu da lista do PCP</span>' : ''}
        </div>` : ''}
      <div class="linha-campos">
        <label class="campo" style="grid-column:span 2">${pcp ? 'Título curto (opcional)' : 'O que é'}<input class="ent" id="dTitulo" value="${esc(d.titulo || '')}" placeholder="${pcp ? esc(pcp.descricao || '') : 'Ex.: Layout novo da moldagem'}"></label>
        <label class="campo">Tipo<select class="ent" id="dTipo">${TIPOS.map(t => `<option ${d.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}${d.tipo && !TIPOS.includes(d.tipo) ? `<option selected>${esc(d.tipo)}</option>` : ''}</select></label>
        <label class="campo">Status<select class="ent" id="dStatus">${ops}</select></label>
      </div>
      <div class="linha-campos" style="margin-top:12px">
        <label class="campo">Responsável<input class="ent" id="dResp" list="dRespLista" value="${esc(d.responsavel || '')}"><datalist id="dRespLista">${responsaveis().map(r => `<option value="${esc(r)}">`).join('')}</datalist></label>
        <label class="campo">Previsão (Engenharia)<input class="ent" type="date" id="dPrev" value="${esc(d.previsao || '')}"></label>
        <label class="campo">Prazo${pcp ? ' (do PCP)' : ''}<input class="ent" type="date" id="dPrazo" value="${esc(d.prazo || '')}" ${pcp ? 'disabled' : ''}></label>
        <label class="campo">% feito<input class="ent" type="number" min="0" max="100" step="5" id="dProg" value="${d.progresso ?? ''}" placeholder="—"></label>
      </div>
      <label class="dem-check"><input type="checkbox" id="dProx" ${d.planejadaPara === prox.id ? 'checked' : ''}> Planejar para a próxima semana <span class="mut">(${esc(textoSemana(prox))})</span></label>
      <label class="campo" style="margin-top:12px">Observação<textarea class="ent" id="dObs" rows="2" placeholder="Ex.: aguardando desenho do cliente">${esc(d.observacao || '')}</textarea></label>
      <div class="dem-and">
        <div class="h">O que foi feito <span class="mut">(cada parte do trabalho, com a data: vai para o relatório da semana)</span></div>
        ${ED ? `<div class="dem-and-novo"><input class="ent" type="date" id="aData" value="${hoje()}"><input class="ent" id="aTexto" placeholder="Ex.: Desenho da caixa de macho pronto; falta a placa"><button class="btn" id="aAdd">Registrar</button></div>` : ''}
        <ul id="aLista">${listaAnd()}</ul>
      </div>
      ${d.criadoEm ? `<p class="mut" style="font-size:12px;margin:10px 0 0">Criada em ${esc(fmtData(d.criadoEm))}${d.concluidoEm ? ' · concluída em ' + esc(fmtData(d.concluidoEm)) : ''}.</p>` : ''}`,
    aoAbrir: el => {
      const pintar = () => { el.querySelector('#aLista').innerHTML = listaAnd(); };
      const registrar = () => {
        const t = el.querySelector('#aTexto'), dt = el.querySelector('#aData');
        if (!t.value.trim()) { t.focus(); return; }
        andamentos.push({ data: dt.value || hoje(), texto: t.value.trim(), por: quem() });
        t.value = ''; pintar(); t.focus();
      };
      const add = el.querySelector('#aAdd'); if (add) add.onclick = registrar;
      const tx = el.querySelector('#aTexto'); if (tx) tx.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); registrar(); } };
      el.querySelector('#aLista').onclick = e => { const b = e.target.closest('[data-tirar]'); if (b) { andamentos.splice(+b.dataset.tirar, 1); pintar(); } };
    },
    botoes: [
      ...(existente ? [{ texto: 'Excluir', cls: 'perigo', esquerda: true, acao: async () => {
        const msg = d.origem === 'pcp' && !d.foraDoPcp
          ? 'Excluir esta demanda? Ela ainda está na lista do PCP: volta (como nova) na próxima colagem. Para tirar da frente, prefira marcar Concluído.'
          : 'Excluir esta demanda e todo o andamento dela?';
        if (!confirm(msg)) return false;
        await banco.apagar(COL.demandas, d.id).catch(e => aviso('Não consegui excluir (' + e.message + ').', 'erro'));
        aviso('Demanda excluída.');
      } }] : []),
      { texto: 'Cancelar' },
      { texto: 'Salvar', cls: 'pri', acao: el => {
        const v = id => el.querySelector(id).value;
        const tit = v('#dTitulo').trim();
        if (!pcp && !tit) { aviso('Escreva o que é a demanda.', 'erro'); el.querySelector('#dTitulo').focus(); return false; }
        const pend = el.querySelector('#aTexto');
        if (pend && pend.value.trim()) andamentos.push({ data: v('#aData') || hoje(), texto: pend.value.trim(), por: quem() });
        d.titulo = tit; d.tipo = v('#dTipo'); d.responsavel = v('#dResp').trim(); d.previsao = v('#dPrev');
        if (!pcp) d.prazo = v('#dPrazo');
        const p = num(v('#dProg')); if (p == null) delete d.progresso; else d.progresso = Math.max(0, Math.min(100, Math.round(p)));
        d.observacao = v('#dObs').trim();
        const marcou = el.querySelector('#dProx').checked;
        if (marcou) d.planejadaPara = prox.id; else if (d.planejadaPara === prox.id) delete d.planejadaPara;
        d.andamentos = andamentos;
        d.status = statusOriginal || null;
        aplicarStatus(d, v('#dStatus'));
        if (!statusOriginal) d.andamentos = d.andamentos.filter(a => !a.auto || a.texto !== nomeStatus('a_fazer'));
        gravar(d);
        aviso(existente ? 'Demanda salva.' : 'Demanda criada.');
      } },
    ],
  });
}
