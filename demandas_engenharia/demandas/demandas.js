// =====================================================================
//  demandas_engenharia/demandas/demandas.js — quadro das demandas da Engenharia
//  As do PCP (colagem da tabela do PCP · Monitor) e as internas (layout, melhorias…).
//  Status muda direto na linha; o clique na linha abre a demanda (dados e andamento).
// =====================================================================
import * as banco from '../../comum/banco.js?v=2.1.0';
import { aviso, janela, esc, icone, filtroDaTela, fmtData } from '../../comum/casca.js?v=2.1.0';
import {
  S, C, ED, COL, STATUS, iniciarTela, aoMudarDados, abrirDemanda, aplicarStatus, gravar, clone, tituloDe, origemDe, aberta, vencida, atrasada,
  responsaveis, ultimoAndamento, semanaDe, proximaSemana, naSemana, textoSemana, norm, dm, url,
} from '../base_demandas.js?v=2.1.0';
import { lerColagem, juntarComPcp } from '../pcp.js?v=2.1.0';

const f = filtroDaTela('demandas', { q: '', st: 'abertas', origem: '', resp: '' });
const ORDEM = { andamento: 0, aguardando: 1, a_fazer: 2, concluido: 3 };

iniciarTela({ ativo: 'demandas', trilha: ['Engenharia', 'Demandas'], desenhar: pagina });
aoMudarDados(() => atualizar());

function pagina() {
  C.innerHTML = `
    <div class="cab">
      <div class="cresce"><h1 class="titulo">Demandas da Engenharia</h1><p class="sub">Do PCP e as que não viram pedido (layout, melhorias, apoio). Status na linha; clique para registrar o que foi feito.</p></div>
      <a class="btn" href="${url('relatorio_semanal')}">${icone('documento')} Relatório da semana</a>
      <button class="btn so-ed" id="btPcp">${icone('subir')} Colar do PCP</button>
      <button class="btn pri so-ed" id="btNova">${icone('mais')} Nova demanda</button>
    </div>
    <div class="kpis" id="kpis"></div>
    <div class="cartao"><div class="corpo livre dem-filtros">
      <div class="busca">${icone('busca')}<input class="ent" id="q" placeholder="Buscar por título, cliente, pedido, código, responsável…" value="${esc(f.q)}" autocomplete="off"></div>
      <div class="fichas" id="fSt"></div>
      <select class="ent" id="fOrigem" style="width:auto"><option value="">Todas as origens</option><option value="pcp">Do PCP</option><option value="interna">Internas</option></select>
      <select class="ent" id="fResp" style="width:auto"></select>
    </div>
    <div class="tab-wrap" id="tabela"></div></div>`;
  const q = C.querySelector('#q');
  q.oninput = () => { f.q = q.value; atualizar(); };
  C.querySelector('#fOrigem').value = f.origem;
  C.querySelector('#fOrigem').onchange = e => { f.origem = e.target.value; atualizar(); };
  C.querySelector('#fResp').onchange = e => { f.resp = e.target.value; atualizar(); };
  C.querySelector('#fSt').onclick = e => { const b = e.target.closest('[data-st]'); if (b) { f.st = b.dataset.st; atualizar(); } };
  C.querySelector('#kpis').onclick = e => { const b = e.target.closest('[data-st]'); if (b) { f.st = b.dataset.st; atualizar(); } };
  C.querySelector('#btNova').onclick = () => abrirDemanda(null);
  C.querySelector('#btPcp').onclick = colarDoPcp;
  const tab = C.querySelector('#tabela');
  tab.onchange = e => {
    const sel = e.target.closest('[data-status]');
    if (sel) { const d = S.demandas.find(x => x.id === sel.dataset.status); if (d) { gravar(aplicarStatus(clone(d), sel.value)); } return; }
    const ck = e.target.closest('[data-prox]');
    if (ck) {
      const d = clone(S.demandas.find(x => x.id === ck.dataset.prox)); const prox = proximaSemana().id;
      if (ck.checked) d.planejadaPara = prox; else if (d.planejadaPara === prox) delete d.planejadaPara;
      gravar(d);
    }
  };
  tab.onclick = e => {
    if (e.target.closest('select,input,label')) return;
    const tr = e.target.closest('tr[data-id]');
    if (tr) abrirDemanda(S.demandas.find(d => d.id === tr.dataset.id));
  };
  atualizar();
}

const passaStatus = d => f.st === 'todas' ? true : f.st === 'abertas' ? aberta(d) : f.st === 'vencidas' ? vencida(d)
  : f.st === 'semana' ? d.status === 'concluido' && naSemana(d.concluidoEm, semanaDe()) : d.status === f.st;

function atualizar() {
  if (!C.querySelector('#tabela')) return;
  const sem = semanaDe(), prox = proximaSemana(sem);
  const conta = st => S.demandas.filter(d => d.status === st).length;
  const kpi = (st, n, nome, cls) => `<button class="kpi ${cls} ${f.st === st ? 'sel' : ''}" data-st="${st}"><b>${n}</b><span>${nome}</span></button>`;
  C.querySelector('#kpis').innerHTML =
    kpi('a_fazer', conta('a_fazer'), 'A fazer', '') +
    kpi('andamento', conta('andamento'), 'Em andamento', 'lar') +
    kpi('aguardando', conta('aguardando'), 'Aguardando', 'amar') +
    kpi('vencidas', S.demandas.filter(vencida).length, 'Prazo vencido', 'verm') +
    kpi('semana', S.demandas.filter(d => d.status === 'concluido' && naSemana(d.concluidoEm, sem)).length, 'Concluídas na semana', 'verde');
  const chips = [['abertas', 'Abertas'], ...STATUS.map(s => [s.id, s.nome]), ['todas', 'Todas']];
  C.querySelector('#fSt').innerHTML = chips.map(([id, nome]) => `<button class="ficha ${f.st === id ? 'sel' : ''}" data-st="${id}">${nome}</button>`).join('');
  const rs = responsaveis();
  C.querySelector('#fResp').innerHTML = `<option value="">Todos os responsáveis</option><option value="-">Sem responsável</option>` + rs.map(r => `<option ${f.resp === r ? 'selected' : ''}>${esc(r)}</option>`).join('');
  C.querySelector('#fResp').value = f.resp;

  const qn = norm(f.q);
  const lista = S.demandas.filter(d => passaStatus(d)
    && (!f.origem || (f.origem === 'pcp') === (d.origem === 'pcp'))
    && (!f.resp || (f.resp === '-' ? !d.responsavel : d.responsavel === f.resp))
    && (!qn || qn.split(/\s+/).every(t => norm([tituloDe(d), origemDe(d), d.tipo, d.responsavel, d.observacao].join(' ')).includes(t))))
    .sort((a, b) => (ORDEM[a.status] ?? 9) - (ORDEM[b.status] ?? 9)
      || (a.status === 'concluido' ? String(b.concluidoEm).localeCompare(String(a.concluidoEm)) : 0)
      || String(a.prazo || a.previsao || '9').localeCompare(String(b.prazo || b.previsao || '9')));

  const tab = C.querySelector('#tabela');
  if (!S.demandas.length) {
    tab.innerHTML = `<div class="vazio">Nenhuma demanda ainda.${ED ? ' Use <b>Colar do PCP</b> para trazer as da Engenharia, ou <b>Nova demanda</b> para as que não viram pedido.' : ''}</div>`;
    return;
  }
  if (!lista.length) { tab.innerHTML = '<div class="vazio">Nenhuma demanda com esse filtro.</div>'; return; }
  tab.innerHTML = `<table class="tab tab-dem"><thead><tr>
      <th>Status</th><th>Demanda</th><th>Responsável</th><th>Previsão</th><th>Prazo</th><th>Feito</th><th title="Planejar para a ${esc(textoSemana(prox))}">Próx. semana</th>
    </tr></thead><tbody>${lista.map(d => linha(d, prox)).join('')}</tbody></table>`;
}

function linha(d, prox) {
  const ult = ultimoAndamento(d);
  return `<tr class="clic st-${d.status}" data-id="${esc(d.id)}">
    <td><select class="ent st-sel st-${d.status}" data-status="${esc(d.id)}">${STATUS.map(s => `<option value="${s.id}" ${d.status === s.id ? 'selected' : ''}>${s.nome}</option>`).join('')}</select></td>
    <td class="dem-tit"><b>${esc(tituloDe(d))}</b>
      <small>${d.origem === 'pcp' ? '<span class="pilula lar">PCP</span> ' : `<span class="pilula">${esc(d.tipo || 'Interna')}</span> `}${d.origem === 'pcp' ? esc(origemDe(d)) : ''}${d.foraDoPcp ? ' <span class="tag alerta">saiu do PCP</span>' : ''}</small>
      ${d.observacao ? `<small class="obs">${esc(d.observacao)}</small>` : ''}</td>
    <td>${esc(d.responsavel || '') || '<span class="mut">—</span>'}</td>
    <td class="${atrasada(d) ? 'txt-verm' : ''}">${esc(dm(d.previsao)) || '<span class="mut">—</span>'}</td>
    <td class="${vencida(d) ? 'txt-verm' : ''}">${esc(dm(d.prazo)) || '<span class="mut">—</span>'}</td>
    <td class="dem-feito">${d.progresso != null ? `<span class="barra"><i style="width:${d.progresso}%"></i></span><span>${d.progresso}%</span>` : ''}
      ${ult ? `<small title="${esc(ult.texto)}">${esc(dm(ult.data))} · ${esc(ult.texto)}</small>` : ''}</td>
    <td class="cen">${aberta(d) ? `<input type="checkbox" data-prox="${esc(d.id)}" ${d.planejadaPara === prox.id ? 'checked' : ''} title="Planejar para a ${esc(textoSemana(prox))}">` : ''}</td>
  </tr>`;
}

// ---------------------------------------------------------------------
// Colar do PCP: tabela copiada do PCP · Monitor (Processo = ENGENHARIA)
// ---------------------------------------------------------------------
function colarDoPcp() {
  let lido = { linhas: [], ignoradas: 0 };
  janela({
    titulo: 'Colar do PCP · Monitor', larga: true,
    html: `<ol class="dem-passos">
        <li>No PCP · Monitor, clique no cartão <b>Engenharia</b> (só as linhas com Processo = ENGENHARIA).</li>
        <li>Selecione a tabela com o mouse, do cabeçalho até a última linha, e dê <b>Ctrl+C</b>.</li>
        <li>Clique na caixa abaixo e dê <b>Ctrl+V</b>.</li>
      </ol>
      <textarea class="ent" id="pTexto" rows="6" placeholder="Cole aqui a tabela do PCP…"></textarea>
      <label class="dem-check"><input type="checkbox" id="pCompleta" checked> É a lista completa da Engenharia: marcar como <b>saiu do PCP</b> as que não vieram</label>
      <div id="pPrev" class="dem-prev"></div>`,
    aoAbrir: el => {
      const t = el.querySelector('#pTexto');
      const prev = () => {
        lido = lerColagem(t.value);
        const r = juntarComPcp(lido.linhas, S.demandas, { listaCompleta: el.querySelector('#pCompleta').checked, col: COL.demandas });
        const p = el.querySelector('#pPrev');
        if (!t.value.trim()) { p.innerHTML = ''; return; }
        if (!lido.linhas.length) {
          p.innerHTML = `<div class="faixa verm">Não achei linhas do PCP no que foi colado. Selecione a tabela inteira (com o cabeçalho OP, Pedido, Cliente…) e copie de novo.${lido.ignoradas ? ` (${lido.ignoradas} linha(s) de outro processo foram deixadas de fora.)` : ''}</div>`;
          return;
        }
        p.innerHTML = `<p><b>${lido.linhas.length}</b> linha(s) da Engenharia${lido.ignoradas ? ` (${lido.ignoradas} de outros processos ficaram de fora)` : ''}:
            <span class="pilula lar">${r.novas.length} nova(s)</span> <span class="pilula">${r.atualizadas.length} atualizada(s)</span>
            ${r.sairam.length ? `<span class="pilula">${r.sairam.length} saíram do PCP</span>` : ''}
            ${r.concluidasAinda.length ? `<span class="mut">· ${r.concluidasAinda.length} já concluída(s) aqui ainda aparece(m) no PCP</span>` : ''}</p>
          <div class="tab-wrap" style="max-height:38vh;overflow:auto"><table class="tab"><thead><tr><th>Pedido</th><th>Cliente</th><th>Código</th><th>Descrição</th><th>Prazo</th><th></th></tr></thead><tbody>
          ${lido.linhas.map(l => `<tr><td>${esc(l.pedido)}</td><td>${esc(l.cliente)}</td><td>${esc(l.codigo)}</td><td>${esc(l.descricao)}</td><td>${esc(fmtData(l.prazo))}</td>
            <td>${r.novas.some(n => n.pcp.chave === l.chave) ? '<span class="tag info">nova</span>' : ''}</td></tr>`).join('')}
          </tbody></table></div>`;
      };
      t.oninput = prev;
      el.querySelector('#pCompleta').onchange = prev;
    },
    botoes: [{ texto: 'Cancelar' }, { texto: 'Trazer para o sistema', cls: 'pri', acao: async el => {
      if (!lido.linhas.length) { aviso('Cole a tabela do PCP primeiro.', 'erro'); return false; }
      const r = juntarComPcp(lido.linhas, S.demandas, { listaCompleta: el.querySelector('#pCompleta').checked, col: COL.demandas });
      try { if (r.ops.length) await banco.emLote(r.ops); }
      catch (e) { console.error(e); aviso('Não consegui gravar (' + e.message + ').', 'erro'); return false; }
      aviso(`PCP: ${r.novas.length} nova(s), ${r.atualizadas.length} atualizada(s)${r.sairam.length ? ', ' + r.sairam.length + ' saíram' : ''}.`);
    } }],
  });
}
