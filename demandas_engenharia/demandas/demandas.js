// =====================================================================
//  demandas_engenharia/demandas/demandas.js — quadro das demandas da Engenharia (como o Trello)
//  Colunas = para quando: Demandas (tudo, sem data prevista) · Esta semana · Semana que vem.
//  Arraste o cartão para mudar de coluna; clique para ver/escrever o que foi feito.
//  A concluída sai das colunas (fica só no status; "Mostrar concluídas" para ver).
//  O cartão mostra só o que o PCP mostra (OP, Pedido, Cliente, Código, Descrição, Qtd, Liga) + o status.
//  Botões: Relatório da semana (relatorio.js), Colar do PCP (pcp.js) e Nova demanda (interna).
// =====================================================================
import * as banco from '../../comum/banco.js?v=2.1.2';
import { aviso, janela, esc, icone, filtroDaTela } from '../../comum/casca.js?v=2.1.2';
import {
  S, C, ED, COL, QUANDO, iniciarTela, aoMudarDados, abrirDemanda, aplicarQuando, gravar, clone, quandoDe, statusDe, tagStatus, atrasadaDe, camposPcp, norm,
} from '../base_demandas.js?v=2.1.2';
import { lerColagem, juntarComPcp } from '../pcp.js?v=2.1.2';
import { abrirRelatorio } from '../relatorio.js?v=2.1.2';

const f = filtroDaTela('demandas', { q: '', concluidas: false });
const ORDEM_ST = { andamento: 0, a_fazer: 1, concluido: 2 };

iniciarTela({ ativo: 'demandas', trilha: ['Engenharia', 'Demandas'], desenhar: pagina });
aoMudarDados(() => atualizar());

function pagina() {
  C.innerHTML = `
    <div class="cab">
      <div class="cresce"><h1 class="titulo">Demandas da Engenharia</h1><p class="sub">Arraste o cartão para a semana em que vai ser feito. Clique no cartão para mudar o status e escrever o que foi feito.</p></div>
      <button class="btn" id="btRel">${icone('documento')} Relatório da semana</button>
      <button class="btn so-ed" id="btPcp">${icone('subir')} Colar do PCP</button>
      <button class="btn pri so-ed" id="btNova">${icone('mais')} Nova demanda</button>
    </div>
    <div class="quadro-barra livre">
      <div class="busca">${icone('busca')}<input class="ent" id="q" placeholder="Buscar por pedido, cliente, código, descrição…" value="${esc(f.q)}" autocomplete="off"></div>
      <label class="dem-check" style="margin:0"><input type="checkbox" id="ckConc" ${f.concluidas ? 'checked' : ''}> Mostrar concluídas <span class="mut" id="nConc"></span></label>
    </div>
    <div class="quadro" id="quadro"></div>`;
  const q = C.querySelector('#q');
  q.oninput = () => { f.q = q.value; atualizar(); };
  C.querySelector('#ckConc').onchange = e => { f.concluidas = e.target.checked; atualizar(); };
  C.querySelector('#btRel').onclick = abrirRelatorio;
  C.querySelector('#btNova').onclick = () => abrirDemanda(null);
  C.querySelector('#btPcp').onclick = colarDoPcp;
  const qd = C.querySelector('#quadro');
  qd.onclick = e => {
    const mais = e.target.closest('[data-nova]'); if (mais) { abrirDemanda(null, mais.dataset.nova); return; }
    const c = e.target.closest('[data-id]'); if (c) abrirDemanda(S.demandas.find(d => d.id === c.dataset.id));
  };
  // arrastar e soltar entre as colunas
  qd.addEventListener('dragstart', e => { const c = e.target.closest('[data-id]'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('arrastando'); });
  qd.addEventListener('dragend', e => { const c = e.target.closest('[data-id]'); if (c) c.classList.remove('arrastando'); qd.querySelectorAll('.alvo').forEach(x => x.classList.remove('alvo')); });
  qd.addEventListener('dragover', e => { const col = e.target.closest('[data-col]'); if (!col || !ED) return; e.preventDefault(); qd.querySelectorAll('.alvo').forEach(x => x !== col && x.classList.remove('alvo')); col.classList.add('alvo'); });
  qd.addEventListener('drop', e => {
    const col = e.target.closest('[data-col]'); if (!col || !ED) return;
    e.preventDefault(); col.classList.remove('alvo');
    const d = S.demandas.find(x => x.id === e.dataTransfer.getData('text/plain'));
    if (d && quandoDe(d) !== col.dataset.col) gravar(aplicarQuando(clone(d), col.dataset.col));
  });
  atualizar();
}

function atualizar() {
  const qd = C.querySelector('#quadro');
  if (!qd) return;
  const qn = norm(f.q);
  const passa = d => !qn || qn.split(/\s+/).every(t => norm(Object.values(camposPcp(d)).join(' ')).includes(t));
  const visivel = d => f.concluidas || statusDe(d) !== 'concluido';
  C.querySelector('#nConc').textContent = '(' + S.demandas.filter(d => statusDe(d) === 'concluido').length + ')';
  const ordem = (a, b) => (ORDEM_ST[statusDe(a)] - ORDEM_ST[statusDe(b)])
    || (atrasadaDe(b) - atrasadaDe(a))
    || String(camposPcp(a).pedido).localeCompare(String(camposPcp(b).pedido), 'pt', { numeric: true });
  qd.innerHTML = QUANDO.map(x => {
    const todas = S.demandas.filter(d => quandoDe(d) === x.id && visivel(d));
    const lista = todas.filter(passa).sort(ordem);
    return `<section class="coluna col-${x.id}" data-col="${x.id}">
      <header><b title="${esc(x.dica || '')}">${x.nome}</b><span class="n">${todas.length}</span>${ED ? `<button class="botao-ic peq" data-nova="${x.id}" title="Nova demanda em ${x.nome}">${icone('mais')}</button>` : ''}</header>
      ${lista.map(cartao).join('') || '<p class="col-vazia">—</p>'}
    </section>`;
  }).join('');
}

function cartao(d) {
  const c = camposPcp(d);
  const pcp = d.origem === 'pcp';
  return `<article class="cartao-d st-${statusDe(d)}" data-id="${esc(d.id)}" ${ED ? 'draggable="true"' : ''}>
    <b>${esc(c.descricao)}</b>
    ${pcp ? `<span class="cli">${esc(c.cliente)}</span>
      <small>${esc(['Ped. ' + (c.pedido || '-'), c.op && 'OP ' + c.op, c.codigo, c.qtd && 'Qtd ' + c.qtd, c.liga].filter(Boolean).join(' · '))}</small>` : ''}
    <div class="rod-c">${tagStatus(d)}${pcp ? '' : '<span class="pilula">Interna</span>'}${atrasadaDe(d) ? '<span class="veio">veio da semana passada</span>' : ''}${d.foraDoPcp ? '<span class="fora">fora do PCP</span>' : ''}</div>
  </article>`;
}

// ---------------------------------------------------------------------
// Colar do PCP: tabela copiada do PCP · Monitor (Processo = ENGENHARIA)
// ---------------------------------------------------------------------
function colarDoPcp() {
  let lido = { linhas: [], ignoradas: 0 };
  janela({
    titulo: 'Colar do PCP · Monitor', larga: true,
    html: `<ol class="dem-passos">
        <li>No PCP · Monitor, clique no cartão <b>Engenharia</b> (ou use a impressão da lista).</li>
        <li>Selecione a tabela com o mouse, do cabeçalho até a última linha, e dê <b>Ctrl+C</b>.</li>
        <li>Clique na caixa abaixo e dê <b>Ctrl+V</b>.</li>
      </ol>
      <textarea class="ent" id="pTexto" rows="6" placeholder="Cole aqui a tabela do PCP…"></textarea>
      <label class="dem-check"><input type="checkbox" id="pCompleta" checked> É a lista completa da Engenharia: as que não vieram saem do quadro (se já tinham algo registrado aqui, ficam com o aviso "fora do PCP")</label>
      <div id="pPrev" class="dem-prev"></div>`,
    aoAbrir: el => {
      const t = el.querySelector('#pTexto');
      const prev = () => {
        lido = lerColagem(t.value);
        const r = juntarComPcp(lido.linhas, S.demandas, { listaCompleta: el.querySelector('#pCompleta').checked, col: COL.demandas });
        const p = el.querySelector('#pPrev');
        if (!t.value.trim()) { p.innerHTML = ''; return; }
        if (!lido.linhas.length) {
          p.innerHTML = `<div class="faixa verm">Não achei linhas do PCP no que foi colado. Selecione a tabela inteira e copie de novo.${lido.ignoradas ? ` (${lido.ignoradas} linha(s) de outro processo foram deixadas de fora.)` : ''}</div>`;
          return;
        }
        p.innerHTML = `<p><b>${lido.linhas.length}</b> linha(s) da Engenharia${lido.ignoradas ? ` (${lido.ignoradas} de outros processos ficaram de fora)` : ''}:
            <span class="pilula lar">${r.novas.length} nova(s)</span> <span class="pilula">${r.atualizadas.length} atualizada(s)</span>
            ${r.sairam.length ? `<span class="pilula">${r.sairam.length} ficam com "fora do PCP"</span>` : ''}
            ${r.removidas.length ? `<span class="pilula" title="Não estão mais no PCP e não tinham nada registrado aqui">${r.removidas.length} sai(em) do quadro</span>` : ''}
          <div class="tab-wrap" style="max-height:38vh;overflow:auto"><table class="tab"><thead><tr><th>OP</th><th>Pedido</th><th>Cliente</th><th>Código</th><th>Descrição</th><th>Qtd</th><th>Liga</th><th></th></tr></thead><tbody>
          ${lido.linhas.map(l => `<tr><td>${esc(l.op || '-')}</td><td>${esc(l.pedido)}</td><td>${esc(l.cliente)}</td><td>${esc(l.codigo)}</td><td>${esc(l.descricao)}</td><td>${esc(l.qtd)}</td><td>${esc(l.liga)}</td>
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
      aviso(`PCP: ${r.novas.length} nova(s), ${r.atualizadas.length} atualizada(s)${r.sairam.length ? ', ' + r.sairam.length + ' saíram' : ''}${r.removidas.length ? ', ' + r.removidas.length + ' removida(s)' : ''}.`);
    } }],
  });
}
