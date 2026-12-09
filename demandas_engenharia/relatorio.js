// =====================================================================
//  demandas_engenharia/relatorio.js — "Relatório da semana" (botão da tela Demandas)
//  Monta, com o que está no quadro agora, o relatório de sexta-feira:
//   1. Concluídas na semana  2. Esta semana (não concluídas)  3. Semana que vem  4. Sem data prevista
//   5. Observações (texto livre, guardado por semana em eng_demandas_semanas/<2026-W50>)
//  Cada parte é uma tabela com as colunas da impressão do PCP (# · OP · Pedido · Cliente ·
//  Código · Descrição · Qtd · Liga); embaixo da descrição, o que foi feito na semana.
//  Imprimir (A4) ou Copiar texto (e-mail, WhatsApp).
// =====================================================================
import * as banco from '../comum/banco.js?v=2.1.2';
import { aviso, janela, esc, icone, fmtData, hoje } from '../comum/casca.js?v=2.1.2';
import { S, ED, COL, quandoDe, statusDe, nomeStatus, atrasadaDe, camposPcp, feitosNa, semanaDe, naSemana, textoSemana, dm } from './base_demandas.js?v=2.1.2';

function partes(sem) {
  const porPedido = (a, b) => String(camposPcp(a).pedido).localeCompare(String(camposPcp(b).pedido), 'pt', { numeric: true });
  const abertas = q => S.demandas.filter(d => statusDe(d) !== 'concluido' && quandoDe(d) === q).sort(porPedido);
  return [
    { titulo: 'Concluídas na semana', lista: S.demandas.filter(d => statusDe(d) === 'concluido' && naSemana(d.concluidoEm, sem)).sort(porPedido), feitos: true },
    { titulo: 'Esta semana (não concluídas)', lista: abertas('esta'), feitos: true, status: true },
    { titulo: 'Semana que vem', lista: abertas('proxima'), feitos: true, status: true },
    { titulo: 'Demandas sem data prevista', lista: abertas('sem'), feitos: false, status: true },
  ];
}

function tabela(lista, sem, comFeitos, comStatus) {
  if (!lista.length) return '<p class="rel-vazio">Nenhuma.</p>';
  return `<table class="rel-tab"><thead><tr><th>#</th><th>OP</th><th>Pedido</th><th>Cliente</th><th>Código</th><th>Descrição</th><th>Qtd</th><th>Liga</th></tr></thead><tbody>
    ${lista.map((d, i) => {
      const c = camposPcp(d);
      const f = comFeitos ? feitosNa(d, sem) : [];
      return `<tr><td class="cen">${i + 1}</td><td>${esc(c.op || '-')}</td><td>${esc(c.pedido || '-')}</td><td>${esc(c.cliente || '-')}</td><td>${esc(c.codigo || '-')}</td>
        <td>${esc(c.descricao)}${comStatus && (statusDe(d) === 'andamento' || atrasadaDe(d)) ? `<div class="rel-st">${[statusDe(d) === 'andamento' && nomeStatus('andamento'), atrasadaDe(d) && 'veio da semana passada'].filter(Boolean).join(' · ')}</div>` : ''}${d.observacao ? `<div class="rel-obs">${esc(d.observacao)}</div>` : ''}${f.length ? `<ul class="rel-feitos">${f.map(a => `<li><b>${esc(dm(a.data))}</b> ${esc(a.texto)}</li>`).join('')}</ul>` : ''}</td>
        <td class="cen">${esc(c.qtd || '-')}</td><td>${esc(c.liga || '-')}</td></tr>`;
    }).join('')}</tbody></table>`;
}

function htmlFolha(sem, obs) {
  return `<div class="rel-folha">
    <header class="rel-cab"><div><b>PROMETALS</b> · Engenharia</div><h2>Relatório semanal da Engenharia</h2><div>${esc(textoSemana(sem))}</div></header>
    ${partes(sem).map((p, i) => `<h3>${i + 1}. ${esc(p.titulo)} <span class="rel-n">(${p.lista.length})</span></h3>${tabela(p.lista, sem, p.feitos, p.status)}`).join('')}
    <h3>5. Observações</h3>
    <div class="rel-obs-imp">${obs ? esc(obs).replace(/\n/g, '<br>') : '<span class="rel-vazio">—</span>'}</div>
    <footer class="rel-rod">Emitido em ${esc(fmtData(hoje()))}</footer>
  </div>`;
}

export function abrirRelatorio() {
  const sem = semanaDe();
  let obs = (S.semanas.find(s => s.id === sem.id) || {}).obs || '';
  let t = null;
  janela({
    titulo: 'Relatório da semana · ' + textoSemana(sem), larga: true,
    html: `<div id="relPrev">${htmlFolha(sem, obs)}</div>
      <label class="campo" style="margin-top:12px">Observações da semana (saem no relatório)<textarea class="ent livre" id="relObs" rows="3" ${ED ? '' : 'disabled'} placeholder="Pontos para falar na reunião (opcional)">${esc(obs)}</textarea></label>`,
    aoAbrir: el => {
      el.querySelector('#relObs').oninput = e => {
        obs = e.target.value;
        el.querySelector('#relPrev').innerHTML = htmlFolha(sem, obs);
        clearTimeout(t);
        t = setTimeout(() => banco.salvar(COL.semanas, sem.id, { obs }).catch(er => aviso('Não consegui salvar (' + er.message + ').', 'erro')), 700);
      };
    },
    botoes: [
      { texto: icone('documento') + ' Copiar texto', livre: true, acao: () => { copiar(sem, obs); return false; } },
      { texto: 'Fechar' },
      { texto: icone('impressora') + ' Imprimir', cls: 'pri', livre: true, acao: () => { imprimir(sem, obs); return false; } },
    ],
  });
}

function imprimir(sem, obs) {
  let area = document.getElementById('areaRelatorio');
  if (!area) { area = document.createElement('div'); area.id = 'areaRelatorio'; document.body.appendChild(area); }
  area.innerHTML = htmlFolha(sem, obs);
  document.body.classList.add('imprimindo-rel');
  const fim = () => { document.body.classList.remove('imprimindo-rel'); area.innerHTML = ''; window.removeEventListener('afterprint', fim); };
  window.addEventListener('afterprint', fim);
  window.print();
}

// Texto simples para e-mail / WhatsApp
function copiar(sem, obs) {
  const L = ['ENGENHARIA — RELATÓRIO SEMANAL', textoSemana(sem)];
  partes(sem).forEach((p, i) => {
    L.push('', `${i + 1}. ${p.titulo.toUpperCase()} (${p.lista.length})`);
    p.lista.forEach(d => {
      const c = camposPcp(d);
      L.push('• ' + [c.pedido && 'Ped. ' + c.pedido, c.cliente, c.codigo, c.descricao, c.liga].filter(Boolean).join(' · ') + (d.observacao ? ' — ' + d.observacao : ''));
      if (p.feitos) feitosNa(d, sem).forEach(a => L.push(`   - ${dm(a.data)} ${a.texto}`));
    });
    if (!p.lista.length) L.push('(nenhuma)');
  });
  if (obs.trim()) L.push('', '5. OBSERVAÇÕES', obs.trim());
  navigator.clipboard.writeText(L.join('\n')).then(() => aviso('Texto copiado. Cole no e-mail ou no WhatsApp.'), () => aviso('Não consegui copiar.', 'erro'));
}
