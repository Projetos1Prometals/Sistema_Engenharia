// =====================================================================
//  demandas_engenharia/relatorio_semanal/relatorio_semanal.js — relatório de sexta-feira
//  1. O que a Engenharia fez na semana: demandas concluídas e as que andaram
//     (o que foi registrado em "O que foi feito", com a data dentro da semana).
//  2. Aguardando: o que está parado esperando alguém.
//  3. Planejamento da próxima semana: abertas marcadas "Próx. semana", com previsão
//     na semana (ou já atrasada) ou com prazo até o fim dela.
//  4. Observações da semana (texto livre, guardado em eng_demandas_semanas/<2026-W50>).
//  ?semana=2026-W50 abre outra semana. Imprimir (A4) ou copiar o texto (e-mail, WhatsApp).
// =====================================================================
import * as banco from '../../comum/banco.js?v=2.1.0';
import { aviso, esc, icone, parametro, fmtData, hoje } from '../../comum/casca.js?v=2.1.0';
import {
  S, C, ED, COL, iniciarTela, aoMudarDados, abrirDemanda, tituloDe, origemDe, aberta, nomeStatus, semanaDe, semanaPorId, proximaSemana,
  naSemana, textoSemana, somarDias, dm, url,
} from '../base_demandas.js?v=2.1.0';

let sem = parametro('semana') ? semanaPorId(parametro('semana')) : semanaDe();

iniciarTela({ ativo: 'relatorio', trilha: ['Engenharia', 'Relatório da semana'], desenhar: pagina });
aoMudarDados(() => pintar());

function pagina() {
  C.innerHTML = `
    <div class="cab nao-imprimir">
      <div class="cresce"><h1 class="titulo">Relatório da semana</h1><p class="sub">O que a Engenharia fez e o planejamento da próxima semana. Sai do que foi registrado nas demandas.</p></div>
      <a class="btn" href="${url('demandas')}">${icone('lista')} Demandas</a>
      <button class="btn" id="btCopiar">${icone('documento')} Copiar texto</button>
      <button class="btn pri" id="btImprimir">${icone('impressora')} Imprimir</button>
    </div>
    <div class="rel-nav nao-imprimir livre">
      <button class="btn peq" id="semAnt">${icone('voltar')} Anterior</button>
      <input class="ent" type="date" id="semData" title="Escolher a semana por um dia dela">
      <button class="btn peq" id="semProx">Próxima ›</button>
      <button class="btn peq link" id="semHoje">Esta semana</button>
    </div>
    <div class="rel-folha" id="folha"></div>`;
  const irPara = s => { sem = s; history.replaceState(null, '', url('relatorio_semanal', s.id === semanaDe().id ? null : { semana: s.id })); pintar(); };
  C.querySelector('#semAnt').onclick = () => irPara(semanaDe(somarDias(sem.ini, -7)));
  C.querySelector('#semProx').onclick = () => irPara(semanaDe(somarDias(sem.ini, 7)));
  C.querySelector('#semHoje').onclick = () => irPara(semanaDe());
  C.querySelector('#semData').onchange = e => { if (e.target.value) irPara(semanaDe(e.target.value)); };
  C.querySelector('#btImprimir').onclick = () => window.print();
  C.querySelector('#btCopiar').onclick = copiar;
  C.querySelector('#folha').onclick = e => {
    const a = e.target.closest('[data-abrir]');
    if (a) abrirDemanda(S.demandas.find(d => d.id === a.dataset.abrir));
  };
  pintar();
}

// ---------------------------------------------------------------------
// O que entra em cada parte
// ---------------------------------------------------------------------
function montar() {
  const prox = proximaSemana(sem);
  const feitosNa = d => (d.andamentos || []).filter(a => !a.auto && naSemana(a.data, sem)).sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const concluidas = S.demandas.filter(d => d.status === 'concluido' && naSemana(d.concluidoEm, sem));
  const andaram = S.demandas.filter(d => !concluidas.includes(d) && (feitosNa(d).length
    || (d.andamentos || []).some(a => a.auto && naSemana(a.data, sem) && /andamento$/i.test(a.texto))));
  const aguardando = S.demandas.filter(d => d.status === 'aguardando');
  const motivo = d => {
    const m = [];
    if (d.planejadaPara === prox.id) m.push('planejada');
    if (d.previsao && d.previsao <= prox.fim) m.push((d.previsao < prox.ini ? 'previsão atrasada ' : 'previsão ') + dm(d.previsao));
    if (d.prazo && d.prazo <= prox.fim) m.push((d.prazo < hoje() ? 'prazo vencido ' : 'prazo ') + dm(d.prazo));
    return m;
  };
  const plano = S.demandas.filter(d => aberta(d) && d.status !== 'aguardando' && motivo(d).length)
    .sort((a, b) => String(a.previsao || a.prazo || '9').localeCompare(String(b.previsao || b.prazo || '9')));
  const novas = S.demandas.filter(d => naSemana(d.criadoEm, sem));
  const obs = (S.semanas.find(s => s.id === sem.id) || {}).obs || '';
  return { prox, feitosNa, concluidas, andaram, aguardando, plano, motivo, novas, obs };
}

const quemDe = d => (d.responsavel ? ' — ' + d.responsavel : '');
const linhaOrigem = d => (d.origem === 'pcp' ? 'PCP · ' + origemDe(d) : d.tipo || 'Interna');

function pintar() {
  const folha = C.querySelector('#folha');
  if (!folha) return;
  C.querySelector('#semData').value = sem.ini;
  const R = montar();
  const item = (d, extra = '') => `<li><a data-abrir="${esc(d.id)}"><b>${esc(tituloDe(d))}</b></a><span class="rel-quem">${esc(quemDe(d))}</span>
    <small>${esc(linhaOrigem(d))}${d.progresso != null && d.status !== 'concluido' ? ' · ' + d.progresso + '% feito' : ''}</small>${extra}</li>`;
  const feitos = d => { const f = R.feitosNa(d); return f.length ? `<ul class="rel-feitos">${f.map(a => `<li><b>${esc(dm(a.data))}</b> ${esc(a.texto)}</li>`).join('')}</ul>` : ''; };
  const vazio = t => `<p class="rel-vazio">${t}</p>`;
  folha.innerHTML = `
    <header class="rel-cab">
      <div><b>PROMETALS</b> · Engenharia</div>
      <h2>Relatório semanal da Engenharia</h2>
      <div>${esc(textoSemana(sem))}</div>
    </header>
    <div class="rel-resumo">
      <span><b>${R.concluidas.length}</b> concluída(s)</span>
      <span><b>${R.andaram.length}</b> em andamento com avanço</span>
      <span><b>${R.aguardando.length}</b> aguardando</span>
      <span><b>${R.novas.length}</b> nova(s) na semana</span>
    </div>

    <h3>1. O que a Engenharia fez na semana</h3>
    <h4>Concluídas</h4>
    ${R.concluidas.length ? `<ul class="rel-lista">${R.concluidas.map(d => item(d, feitos(d))).join('')}</ul>` : vazio('Nenhuma demanda concluída nesta semana.')}
    <h4>Avançaram (feito em partes)</h4>
    ${R.andaram.length ? `<ul class="rel-lista">${R.andaram.map(d => item(d, feitos(d))).join('')}</ul>` : vazio('Nada registrado em "O que foi feito" nesta semana.')}

    <h3>2. Aguardando</h3>
    ${R.aguardando.length ? `<ul class="rel-lista">${R.aguardando.map(d => item(d, d.observacao ? `<div class="rel-obs">${esc(d.observacao)}</div>` : '')).join('')}</ul>` : vazio('Nada parado esperando.')}

    <h3>3. Planejamento para a próxima semana <span class="rel-sem">${esc(textoSemana(R.prox))}</span></h3>
    ${R.plano.length ? `<ul class="rel-lista">${R.plano.map(d => item(d, `<div class="rel-motivo">${esc(nomeStatus(d.status))} · ${esc(R.motivo(d).join(' · '))}${d.observacao ? ' · ' + esc(d.observacao) : ''}</div>`)).join('')}</ul>`
      : vazio('Nada planejado ainda. Marque "Próx. semana" nas demandas ou preencha a previsão.')}

    <h3>4. Observações</h3>
    <textarea class="ent rel-obs-ed nao-imprimir" id="obsSem" rows="3" placeholder="Pontos para falar na reunião (opcional)…" ${ED ? '' : 'disabled'}>${esc(R.obs)}</textarea>
    <div class="rel-obs-imp">${R.obs ? esc(R.obs).replace(/\n/g, '<br>') : '<span class="rel-vazio">—</span>'}</div>
    <footer class="rel-rod">Emitido em ${esc(fmtData(hoje()))}</footer>`;
  const o = folha.querySelector('#obsSem');
  let t = null;
  o.oninput = () => {
    folha.querySelector('.rel-obs-imp').innerHTML = esc(o.value).replace(/\n/g, '<br>') || '—';
    clearTimeout(t);
    const id = sem.id, valor = o.value;
    t = setTimeout(() => banco.salvar(COL.semanas, id, { obs: valor }).catch(e => aviso('Não consegui salvar (' + e.message + ').', 'erro')), 700);
  };
}

// Texto simples para e-mail / WhatsApp
function copiar() {
  const R = montar();
  const L = [];
  const it = d => '• ' + tituloDe(d) + quemDe(d) + (d.origem === 'pcp' && d.pcp ? ` (${[d.pcp.cliente, 'ped. ' + d.pcp.pedido].filter(Boolean).join(', ')})` : '')
    + (d.progresso != null && d.status !== 'concluido' ? ` [${d.progresso}%]` : '');
  const feitos = d => R.feitosNa(d).map(a => `   - ${dm(a.data)} ${a.texto}`);
  L.push(`ENGENHARIA — RELATÓRIO SEMANAL`, textoSemana(sem), '');
  L.push('1. O QUE FIZEMOS NA SEMANA');
  if (R.concluidas.length) { L.push('Concluídas:'); R.concluidas.forEach(d => L.push(it(d), ...feitos(d))); }
  if (R.andaram.length) { L.push('Avançaram:'); R.andaram.forEach(d => L.push(it(d), ...feitos(d))); }
  if (!R.concluidas.length && !R.andaram.length) L.push('(nada registrado)');
  L.push('', '2. AGUARDANDO');
  R.aguardando.forEach(d => L.push(it(d) + (d.observacao ? ' — ' + d.observacao : '')));
  if (!R.aguardando.length) L.push('(nada)');
  L.push('', '3. PLANEJAMENTO — ' + textoSemana(R.prox).toUpperCase());
  R.plano.forEach(d => L.push(it(d) + ' — ' + R.motivo(d).join(', ')));
  if (!R.plano.length) L.push('(nada planejado)');
  if (R.obs.trim()) L.push('', '4. OBSERVAÇÕES', R.obs.trim());
  const texto = L.join('\n');
  navigator.clipboard.writeText(texto).then(() => aviso('Texto copiado. Cole no e-mail ou no WhatsApp.'), () => aviso('Não consegui copiar.', 'erro'));
}
