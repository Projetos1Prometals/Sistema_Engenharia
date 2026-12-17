// =====================================================================
//  demandas_engenharia/demandas/demandas.js — quadro das demandas da Engenharia (como o Trello)
//  Colunas = status: Demandas (a fazer) · Planejado · Em andamento · Concluído. Arraste o cartão para
//  mudar de coluna; clique para ver/escrever o que foi feito. O cartão mostra só o que o PCP
//  mostra (OP, Pedido, Cliente, Código, Descrição, Qtd, Liga). Sem data de entrega.
//  Botões: Relatório da semana (relatorio.js), Atualizar do PCP (pcp.js) e Nova demanda (interna).
// =====================================================================
import * as banco from '../../comum/banco.js?v=2.1.30';
import { aviso, janela, esc, icone, filtroDaTela } from '../../comum/casca.js?v=2.1.30';
import { S, C, ED, COL, STATUS, iniciarTela, aoMudarDados, abrirDemanda, aplicarStatus, gravar, clone, colunaDe, camposPcp, norm, ultimoStatus, dm } from '../base_demandas.js?v=2.1.30';
import { htmlLeitura, ligarLeitura } from '../../comum/api_prometals.js?v=2.1.30';
import { lerColagem, lerDaApi, juntarComPcp } from '../pcp.js?v=2.1.30';
import { abrirRelatorio } from '../relatorio.js?v=2.1.30';

const f = filtroDaTela('demandas', { q: '', todasConcluidas: false });
const MAX_CONCLUIDAS = 15;          // na coluna Concluído, só as mais recentes (o resto com "mostrar todas")

iniciarTela({ ativo: 'demandas', trilha: ['Engenharia', 'Demandas'], desenhar: pagina });
aoMudarDados(() => atualizar());

function pagina() {
  C.innerHTML = `
    <div class="cab">
      <div class="cresce"><h1 class="titulo">Demandas da Engenharia</h1><p class="sub">Arraste o cartão para mudar o status. Clique no cartão para escrever o status.</p></div>
      <button class="btn" id="btRel">${icone('documento')} Relatório da semana</button>
      <button class="btn so-ed" id="btPcp">${icone('baixar')} Atualizar do PCP</button>
      <button class="btn pri so-ed" id="btNova">${icone('mais')} Nova demanda</button>
    </div>
    <div class="busca livre quadro-busca">${icone('busca')}<input class="ent" id="q" placeholder="Buscar por pedido, cliente, código, descrição…" value="${esc(f.q)}" autocomplete="off"></div>
    <div class="quadro" id="quadro"></div>`;
  const q = C.querySelector('#q');
  q.oninput = () => { f.q = q.value; atualizar(); };
  C.querySelector('#btRel').onclick = abrirRelatorio;
  C.querySelector('#btNova').onclick = () => abrirDemanda(null);
  C.querySelector('#btPcp').onclick = atualizarDoPcp;
  const qd = C.querySelector('#quadro');
  qd.onclick = e => {
    const mais = e.target.closest('[data-nova]'); if (mais) { abrirDemanda(null, mais.dataset.nova); return; }
    const tod = e.target.closest('[data-todas]'); if (tod) { f.todasConcluidas = !f.todasConcluidas; atualizar(); return; }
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
    if (d && colunaDe(d) !== col.dataset.col) gravar(aplicarStatus(clone(d), col.dataset.col));
  });
  atualizar();
}

function atualizar() {
  const qd = C.querySelector('#quadro');
  if (!qd) return;
  const qn = norm(f.q);
  const passa = d => !qn || qn.split(/\s+/).every(t => norm(Object.values(camposPcp(d)).join(' ')).includes(t));
  const porPedido = (a, b) => String(camposPcp(a).pedido).localeCompare(String(camposPcp(b).pedido), 'pt', { numeric: true });
  qd.innerHTML = STATUS.map(s => {
    let lista = S.demandas.filter(d => colunaDe(d) === s.id && passa(d));
    let rodape = '';
    if (s.id === 'concluido') {
      lista.sort((a, b) => String(b.concluidoEm || '').localeCompare(String(a.concluidoEm || '')));
      if (lista.length > MAX_CONCLUIDAS) {
        rodape = `<button class="btn link peq" data-todas>${f.todasConcluidas ? 'Mostrar só as mais recentes' : `Mostrar todas (${lista.length})`}</button>`;
        if (!f.todasConcluidas) lista = lista.slice(0, MAX_CONCLUIDAS);
      }
    } else lista.sort(porPedido);
    return `<section class="coluna col-${s.id}" data-col="${s.id}">
      <header><b>${s.nome}</b><span class="n">${S.demandas.filter(d => colunaDe(d) === s.id).length}</span>${ED && s.id !== 'concluido' ? `<button class="botao-ic peq" data-nova="${s.id}" title="Nova demanda em ${s.nome}">${icone('mais')}</button>` : ''}</header>
      ${lista.map(cartao).join('') || '<p class="col-vazia">—</p>'}${rodape}
    </section>`;
  }).join('');
}

function cartao(d) {
  const c = camposPcp(d);
  const pcp = d.origem === 'pcp';
  return `<article class="cartao-d" data-id="${esc(d.id)}" ${ED ? 'draggable="true"' : ''}>
    <b>${esc(c.descricao)}</b>
    ${pcp ? `<span class="cli">${esc(c.cliente)}</span>
      <small>${esc(['Ped. ' + (c.pedido || '-'), c.op && 'OP ' + c.op, c.codigo, c.qtd && 'Qtd ' + c.qtd, c.liga].filter(Boolean).join(' · '))}</small>`
      : '<small><span class="pilula">Interna</span></small>'}
    ${(st => st ? `<small class="st-d"><b>${esc(dm(st.data))}</b> ${esc(st.texto)}</small>` : '')(ultimoStatus(d))}
    ${d.foraDoPcp ? '<small class="fora">fora do PCP</small>' : ''}
  </article>`;
}

// ---------------------------------------------------------------------
// Atualizar do PCP: os itens do cartão Engenharia, pela API (de reserva, a tabela copiada e colada)
// ---------------------------------------------------------------------
function atualizarDoPcp() {
  let lido = { linhas: [], ignoradas: 0 };
  const juntar = el => juntarComPcp(lido.linhas, S.demandas, { listaCompleta: lido.daApi || el.querySelector('#pCompleta').checked, col: COL.demandas });
  janela({
    titulo: 'Atualizar do PCP · Monitor', larga: true,
    html: htmlLeitura([
      'No PCP · Monitor, clique no cartão <b>Engenharia</b> (ou use a impressão da lista).',
      'Selecione a tabela com o mouse, do cabeçalho até a última linha, e dê <b>Ctrl+C</b>.',
      'Clique na caixa abaixo e dê <b>Ctrl+V</b>.',
    ], `<textarea class="ent" id="pTexto" rows="6" placeholder="Cole aqui a tabela do PCP…"></textarea>
      <label class="dem-check"><input type="checkbox" id="pCompleta" checked> É a lista completa da Engenharia: as que não vieram saem do quadro (se já tinham algo registrado aqui, ficam com o aviso "fora do PCP")</label>`)
      + '<div id="pPrev" class="dem-prev"></div>',
    aoAbrir: el => {
      const t = el.querySelector('#pTexto');
      const prev = () => {
        const p = el.querySelector('#pPrev');
        if (!lido.daApi && !t.value.trim()) { p.innerHTML = ''; return; }
        if (!lido.linhas.length) {
          p.innerHTML = lido.daApi ? '<div class="faixa lar">O PCP não devolveu nenhum item na Engenharia. Nada será mudado no quadro.</div>'
            : `<div class="faixa verm">Não achei linhas do PCP no que foi colado. Selecione a tabela inteira e copie de novo.${lido.ignoradas ? ` (${lido.ignoradas} linha(s) de outro processo foram deixadas de fora.)` : ''}</div>`;
          return;
        }
        const r = juntar(el);
        p.innerHTML = `<p><b>${lido.linhas.length}</b> linha(s) da Engenharia${lido.ignoradas ? ` (${lido.ignoradas} de outros processos ficaram de fora)` : ''}:
            <span class="pilula lar">${r.novas.length} nova(s)</span> <span class="pilula">${r.atualizadas.length} atualizada(s)</span>
            ${r.sairam.length ? `<span class="pilula">${r.sairam.length} ficam com "fora do PCP"</span>` : ''}
            ${r.removidas.length ? `<span class="pilula" title="Não estão mais no PCP e não tinham nada registrado aqui">${r.removidas.length} sai(em) do quadro</span>` : ''}
          <div class="tab-wrap" style="max-height:38vh;overflow:auto"><table class="tab"><thead><tr><th>OP</th><th>Pedido</th><th>Cliente</th><th>Código</th><th>Descrição</th><th>Qtd</th><th>Liga</th><th></th></tr></thead><tbody>
          ${lido.linhas.map(l => `<tr><td>${esc(l.op || '-')}</td><td>${esc(l.pedido)}</td><td>${esc(l.cliente)}</td><td>${esc(l.codigo)}</td><td>${esc(l.descricao)}</td><td>${esc(l.qtd)}</td><td>${esc(l.liga)}</td>
            <td>${r.novas.some(n => n.pcp.chave === l.chave && (n.pcp.id || '') === (l.id || '')) ? '<span class="tag info">nova</span>' : ''}</td></tr>`).join('')}
          </tbody></table></div>`;
      };
      el.querySelector('#pCompleta').onchange = prev;
      ligarLeitura(el, { ler: lerDaApi, aoLer: r => { lido = r; prev(); }, aoColar: s => { lido = lerColagem(s); prev(); } });
    },
    botoes: [{ texto: 'Cancelar' }, { texto: 'Trazer para o sistema', cls: 'pri', acao: async el => {
      if (!lido.linhas.length) { aviso('Nada lido do PCP ainda.', 'erro'); return false; }
      const r = juntar(el);
      try { if (r.ops.length) await banco.emLote(r.ops); }
      catch (e) { console.error(e); aviso('Não consegui gravar (' + e.message + ').', 'erro'); return false; }
      aviso(`PCP: ${r.novas.length} nova(s), ${r.atualizadas.length} atualizada(s)${r.sairam.length ? ', ' + r.sairam.length + ' saíram' : ''}${r.removidas.length ? ', ' + r.removidas.length + ' removida(s)' : ''}.`);
    } }],
  });
}
