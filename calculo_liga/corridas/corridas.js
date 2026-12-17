// =====================================================================
//  calculo_liga/corridas/corridas.js — tela Corridas (lista)
// =====================================================================
import * as banco from '../../comum/banco.js?v=2.1.31';
import { esc, fmtKg, fmtData, icone, podeVer, filtroDaTela, janela, aviso } from '../../comum/casca.js?v=2.1.31';
import { COL, mesmaLiga, conferir, numeroCorrida, statusCorrida, temAnalise, corridaPrevista, idLivre, corridaComNumero, lerOps, anoCorrida } from '../calculo.js?v=2.1.31';
import { S, C, cfg, ligaDe, optLigas, url, iniciarTela, aoMudarDados, proximosNumeros, avancarContadores, semMeta } from '../base_liga.js?v=2.1.31';
import { htmlLeitura, ligarLeitura } from '../../comum/api_prometals.js?v=2.1.31';
import { lerHistoricoFs, lerDaApi, juntarComCorridas } from '../historico_fs.js?v=2.1.31';

const f = filtroDaTela('corridas', { liga: '', q: '' });   // mostra sempre todas (os chips Aguardando, Fora da norma, Previstas e Histórico saíram a pedido do usuário, 2026-12-10)
iniciarTela({ tela: 'corridas', trilha: ['Cálculo de Liga', 'Corridas'], desenhar });

function desenhar() {
  C.innerHTML = `
    <div class="cab">
      <div class="cresce"><h1 class="titulo">Corridas</h1><p class="sub">Carga do forno, boletim para o forneiro e resultado do laboratório de cada corrida.</p></div>
      ${podeVer('amostras') ? `<a class="btn" href="${url('amostras_dia')}" title="Etiquetas do saquinho e dos retornos e o formulário do laboratório">${icone('tubo')} Amostras do dia</a>` : ''}
      <button class="btn so-ed" id="btHistFs" title="Histórico de Corridas do outro sistema: as OPs dos produtos de cada FS vão para a corrida com o mesmo FS">${icone('baixar')} Buscar OPs do FS</button>
      <button class="btn so-ed" id="btReservar" title="Cria corridas previstas (sem carga) com os próximos números e as OPs do pedido">${icone('lista')} Reservar corridas</button>
      <a class="btn pri so-ed" href="${url('ficha_corrida')}">${icone('mais')} Nova corrida</a>
    </div>
    <div class="kpis" id="kpis"></div>
    <div class="cartao livre"><div class="corpo" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <select class="ent" id="fLiga" style="width:auto;min-width:150px">${optLigas(f.liga, 'Todas as ligas')}</select>
      <div class="busca">${icone('busca')}<input class="ent" id="fq" placeholder="Buscar nº da corrida, OP, FS, liga ou retorno…" value="${esc(f.q)}"></div>
    </div></div>
    <div class="cartao"><div class="tab-wrap" id="tabela"></div></div>`;
  C.querySelector('#btReservar').onclick = reservarCorridas;
  C.querySelector('#btHistFs').onclick = buscarOpsDoFs;
  C.querySelector('#fLiga').onchange = e => { f.liga = e.target.value; atualizar(); };
  C.querySelector('#fq').oninput = e => { f.q = e.target.value; atualizar(); };
  C.querySelector('#tabela').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) location.href = url('ficha_corrida', { id: tr.dataset.id }); };

  function linhas() {
    return S.corridas.map(c => {
      const liga = ligaDe(c.liga);
      const st = statusCorrida(c, liga, c.retornoGerado ? S.retPorCod.get(c.retornoGerado) : null);
      const est = c.origem === 'planilha' ? (c.estimadoPlanilha || {}) : (c.estimado || {});
      return { c, liga, st, foraEst: conferir(est, liga) };
    });
  }
  function atualizar() {
    const ano = String(new Date().getFullYear());
    const todas = linhas();
    const doSistema = todas.filter(x => x.c.origem !== 'planilha');
    const doAno = todas.filter(x => String(x.c.data || '').startsWith(ano) && !corridaPrevista(x.c));
    const aguardando = doSistema.filter(x => x.st.cod === 'aguardando');
    const previstas = todas.filter(x => corridaPrevista(x.c));
    const fora = todas.filter(x => x.st.cod === 'fora');
    const cargas = doAno.map(x => +x.c.carga || 0).filter(Boolean);
    const kpi = (chip, n, rot, cls) => `<div class="kpi ${cls}"><b>${n}</b><span>${rot}</span></div>`;
    C.querySelector('#kpis').innerHTML =
      kpi('todas', doAno.length, 'Corridas em ' + ano, '') +
      kpi('aguardando', aguardando.length, 'Aguardando análise', 'amar') +
      kpi('fora', fora.length, 'Análise fora da norma', 'verm') +
      (previstas.length ? kpi('prevista', previstas.length, 'Previstas (sem carga)', '') : '') +
      `<div class="kpi verde"><b>${cargas.length ? fmtKg(cargas.reduce((a, b) => a + b, 0) / cargas.length) : '–'}</b><span>Carga média ${ano} (kg)</span></div>`;

    const q = f.q.trim().toLowerCase();
    let lista = todas.filter(x => {
      if (f.liga && !mesmaLiga(S.ligas, x.c.liga, f.liga)) return false;
      if (q) {
        const alvo = [numeroCorrida(x.c), x.c.liga, x.c.fs, (x.c.ops || []).join(' '), x.c.opsTexto, (x.c.opsProdutos || []).join(' '), (x.c.produtos || []).map(p => p.cliente + ' ' + p.codigo).join(' '), (x.c.retornos || []).map(r => r.codigo).join(' '), x.c.retornoGerado, x.c.lab && x.c.lab.relatorio].join(' ').toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
    // prevista sem data fica no alto (é futura)
    // em sequência do nº da corrida: ano, nº anual (maior primeiro); sem nº anual, pela data
    lista.sort((a, b) => (+anoCorrida(b.c) || 0) - (+anoCorrida(a.c) || 0) || (+b.c.anual || 0) - (+a.c.anual || 0) || String(b.c.data || '').localeCompare(String(a.c.data || '')) || String(b.c.id).localeCompare(String(a.c.id)));
    const total = lista.length;
    lista = lista.slice(0, 300);
    C.querySelector('#tabela').innerHTML = !total ? `<div class="vazio">${S.corridas.length ? 'Nenhuma corrida com esses filtros.' : 'Nenhuma corrida ainda. Clique em <b>Nova corrida</b> ou importe a planilha em Configurações.'}</div>` : `
      <table class="tab"><thead><tr>
        <th>Corrida</th><th>Data</th><th>Liga</th><th>FS / OPs</th><th class="dir">Carga (kg)</th><th class="dir">Temp.</th><th>Retornos usados</th><th>Estimado</th><th>Análise</th>
      </tr></thead><tbody>
      ${lista.map(({ c, st, foraEst }) => `<tr class="clic" data-id="${esc(c.id)}">
        <td class="num"><b>${esc(numeroCorrida(c))}</b>${c.origem === 'planilha' ? ' <span class="pilula" title="Importada da planilha">planilha</span>' : ''}</td>
        <td class="num">${fmtData(c.data)}</td>
        <td><span class="pilula lar">${esc(c.liga || '?')}</span></td>
        <td>${c.fs ? `<b>${esc(c.fs)}</b> ` : ''}<span class="mut">${esc((c.ops || []).join(', ') || c.opsTexto || '')}</span></td>
        <td class="dir num ${cargaClasse(c.carga)}">${corridaPrevista(c) ? "" : fmtKg(c.carga)}</td>
        <td class="dir num">${c.temperatura ? esc(c.temperatura) + '°' : ''}</td>
        <td class="mut">${esc((c.retornos || []).map(r => r.codigo).join(', '))}</td>
        <td>${corridaPrevista(c) ? '<span class="mut">–</span>' : c.origem === 'planilha' && !temAnalise(c.estimadoPlanilha) ? '<span class="mut" title="A planilha Controle de Corrida não tem a composição estimada">–</span>'
          : foraEst.length ? `<span class="tag alerta" title="${esc(foraEst.join(', '))}">${foraEst.length} fora</span>` : '<span class="tag ok">ok</span>'}</td>
        <td><span class="tag ${st.cls}" title="${esc(st.fora.join(', '))}">${st.texto}</span></td>
      </tr>`).join('')}</tbody></table>
      ${total > 300 ? `<div class="vazio">Mostrando as 300 mais recentes de ${total}. Use a busca para achar as outras.</div>` : ''}`;
  }
  aoMudarDados(atualizar);
  atualizar();
}

// Reservar corridas para um pedido (rastreabilidade na peça): cria corridas previstas — sem carga, sem retorno —
// com os próximos nº anual e nº refratário em sequência, cada uma com a(s) sua(s) OP(s). A carga é lançada depois, na ficha.
function reservarCorridas() {
  const anoHoje = new Date().getFullYear();
  let ops = [];   // texto das OPs de cada linha (guardado ao mudar a quantidade)
  janela({
    titulo: 'Reservar corridas',
    larga: true,
    html: `<p class="mut" style="margin-top:0">Cria corridas <b>previstas</b> (sem carga) com os próximos números, cada uma com as OPs do pedido. Elas não geram retorno nem entram nas amostras do dia e no consumo até a carga ser lançada na ficha.</p>
      <div class="linha-campos">
        <label class="campo">Liga<select class="ent" id="rLiga">${optLigas('')}</select></label>
        <label class="campo">Quantas corridas<input class="ent num" id="rQtd" type="number" min="1" max="60" value="1"></label>
        <label class="campo">Ano<select class="ent" id="rAno">${[anoHoje, anoHoje + 1].map(a => `<option>${a}</option>`).join('')}</select></label>
        <label class="campo">Data prevista (opcional)<input class="ent" id="rData" type="date"></label>
      </div>
      <div class="linha-campos" style="margin-top:12px">
        <label class="campo">1º nº anual<input class="ent num" id="rAnual" type="number" min="1"></label>
        <label class="campo">1º nº refratário<input class="ent num" id="rRef" type="number" min="1"></label>
        <label class="campo">1ª OP (preenche em sequência)<input class="ent num" id="rOp" inputmode="numeric" placeholder="ex.: 3571"></label>
      </div>
      <p class="mut" style="margin:12px 0 6px">O nº anual recomeça em 1 a cada ano. Cada linha aceita mais de uma OP (ex.: 3571, 3572). Pode colar uma coluna de OPs do Excel na primeira linha.</p>
      <div class="tab-wrap" id="rLinhas"></div>`,
    botoes: [{ texto: 'Cancelar' }, { texto: 'Reservar', cls: 'pri', acao: salvar }],
    aoAbrir(el) {
      const $ = s => el.querySelector(s);
      const qtd = () => Math.max(1, Math.min(60, Math.round(+$('#rQtd').value || 1)));
      const lerTela = () => { el.querySelectorAll('[data-op]').forEach(i => { ops[+i.dataset.op] = i.value; }); };
      // Ano que vem: o refratário fica em branco (este ano ainda terá corridas antes delas no forno); é preenchido ao fundir
      const numerar = () => {
        const p = proximosNumeros(+$('#rAno').value), fut = +$('#rAno').value > anoHoje, rf = $('#rRef');
        $('#rAnual').value = p.anual;
        rf.disabled = fut; rf.value = fut ? '' : p.refratario; rf.placeholder = fut ? 'definido ao fundir' : '';
      };
      const desenharLinhas = () => {
        lerTela();
        const an = Math.round(+$('#rAnual').value || 1), rf = Math.round(+$('#rRef').value || 0);
        $('#rLinhas').innerHTML = `<table class="tab"><thead><tr><th>Nº refratário</th><th>Nº anual</th><th>OPs</th></tr></thead><tbody>
          ${Array.from({ length: qtd() }, (_, i) => `<tr><td class="num">${rf ? rf + i : '<span class="mut" title="Preenchido quando a carga for lançada">ao fundir</span>'}</td><td class="num">${an + i}</td>
            <td><input class="ent" data-op="${i}" value="${esc(ops[i] || '')}"></td></tr>`).join('')}</tbody></table>`;
      };
      $('#rQtd').oninput = desenharLinhas;
      $('#rAnual').oninput = desenharLinhas;
      $('#rRef').oninput = desenharLinhas;
      $('#rAno').onchange = () => { $('#rData').value = ''; numerar(); desenharLinhas(); };
      // a data manda no ano
      $('#rData').onchange = e => {
        const a = e.target.value.slice(0, 4);
        if (a && a !== $('#rAno').value) {
          if (![...$('#rAno').options].some(o => o.value === a)) $('#rAno').insertAdjacentHTML('beforeend', `<option>${a}</option>`);
          $('#rAno').value = a; numerar(); desenharLinhas();
        }
      };
      $('#rOp').oninput = e => {
        const v = parseInt(e.target.value, 10);
        if (!v) return;
        ops = Array.from({ length: qtd() }, (_, i) => String(v + i));
        el.querySelectorAll('[data-op]').forEach(i => { i.value = ops[+i.dataset.op]; });
      };
      // Colar uma coluna do Excel: uma linha por corrida (a quantidade cresce se preciso)
      $('#rLinhas').addEventListener('paste', e => {
        const alvo = e.target.closest('[data-op]');
        const linhasColadas = (e.clipboardData.getData('text') || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (!alvo || linhasColadas.length < 2) return;
        e.preventDefault();
        lerTela();
        const ini = +alvo.dataset.op;
        linhasColadas.forEach((s, k) => { ops[ini + k] = s.replace(/\t+/g, ', '); });
        $('#rQtd').value = Math.max(qtd(), Math.min(60, ini + linhasColadas.length));
        ops = ops.slice(0, 60);
        desenharLinhas();
      });
      numerar();
      desenharLinhas();
    },
  });

  async function salvar(el) {
    const nomeLiga = el.querySelector('#rLiga').value;
    if (!nomeLiga) { aviso('Escolha a liga.', 'erro'); return false; }
    const liga = ligaDe(nomeLiga);
    const data = el.querySelector('#rData').value || '';
    const anoC = data ? +data.slice(0, 4) : +el.querySelector('#rAno').value;
    const futuro = anoC > anoHoje;   // ano que vem: sem refratário e sem mexer nos contadores deste ano
    const an = Math.round(+el.querySelector('#rAnual').value || 0), rf = futuro ? 0 : Math.round(+el.querySelector('#rRef').value || 0);
    if (an < 1 || (!futuro && rf < 1)) { aviso('Informe o 1º nº anual e o 1º nº refratário.', 'erro'); return false; }
    const linhas = [...el.querySelectorAll('[data-op]')].map((i, k) => ({ anual: an + k, refratario: futuro ? '' : rf + k, opsTexto: i.value.trim() }));
    const nome = l => (l.refratario ? l.refratario + ' / ' : '') + l.anual;
    const novas = linhas.map(l => ({ id: idLivre({ anual: l.anual, data, ano: anoC }, S.corridas), l }));
    const repetida = novas.find(x => corridaComNumero(S.corridas, anoC, x.l.anual));
    if (repetida) { aviso(`Já existe a corrida anual ${repetida.l.anual} em ${anoC}. Confira o 1º nº anual.`, 'erro'); return false; }
    const ult = linhas[linhas.length - 1];
    const semOp = linhas.filter(l => !lerOps(l.opsTexto).length).length;
    if (semOp && !confirm(`${semOp} corrida(s) sem OP. Reservar assim mesmo?`)) return false;
    try {
      await Promise.all(novas.map(({ id, l }) => banco.salvar(COL.corridas, id, {
        origem: 'sistema', data, ano: anoC, anual: l.anual, refratario: l.refratario,
        liga: liga ? liga.nome : nomeLiga, ligaId: liga ? liga.id : '',
        fs: '', ops: lerOps(l.opsTexto), temperatura: '',
        retornos: [], manuais: [], materiais: {}, carga: 0, estimado: {}, real: {}, lab: {}, retornoGerado: '', obs: '',
      })));
      if (!futuro) await avancarContadores(anoC, ult.anual, ult.refratario);
    } catch (e) { aviso('Erro ao reservar: ' + e.message, 'erro'); return false; }
    aviso((linhas.length === 1 ? `Corrida ${nome(linhas[0])} (${anoC}) reservada.` : `${linhas.length} corridas de ${anoC} reservadas: ${nome(linhas[0])} a ${nome(ult)}.`) + (futuro ? ' O refratário é preenchido quando a carga for lançada.' : ''));
  }
}

function cargaClasse(kg) {
  const { min, max } = cfg().forno || {};
  if (!kg) return '';
  if (max && kg > max) return 'txt-verm';
  if (min && kg < min) return 'txt-amar';
  return '';
}

// ---------------------------------------------------------------------
// Buscar OPs do FS (API; de reserva, colagem): "Histórico de Corridas" do outro sistema (Manufatura). Cada bloco FS-0257 traz as OPs
// dos produtos que vão para a produção com aquela corrida; vão para a corrida com o mesmo FS
// (corrida.opsProdutos + corrida.produtos com cliente, código, descrição, moldes e peso). historico_fs.js
// ---------------------------------------------------------------------
function buscarOpsDoFs() {
  let lido = { blocos: new Map(), escondidas: 0 };
  janela({
    titulo: 'Buscar OPs do FS (Histórico de Corridas)', larga: true,
    html: htmlLeitura([
      'No outro sistema, abra <b>Manufatura → Histórico de Corridas</b> (com a busca vazia).',
      'Selecione os FS com o mouse (ou <b>Ctrl+A</b>) e dê <b>Ctrl+C</b>.',
      'Clique na caixa abaixo e dê <b>Ctrl+V</b>.',
    ], '<textarea class="ent" id="hTexto" rows="6" placeholder="Cole aqui o histórico de corridas…"></textarea>') + '<div id="hPrev"></div>',
    aoAbrir: el => {
      const t = el.querySelector('#hTexto');
      const prev = () => {
        const p = el.querySelector('#hPrev');
        if (!lido.daApi && !t.value.trim()) { p.innerHTML = ''; return; }
        if (!lido.blocos.size) { p.innerHTML = lido.daApi ? '<div class="faixa lar">Nenhuma corrida com OPs no outro sistema nos últimos 90 dias.</div>' : '<div class="faixa verm">Não achei FS com OPs (FS-0257 e a tabela # · OP · Cliente…) no que foi colado. Copie de novo, do FS até a última OP.</div>'; return; }
        const j = juntarComCorridas(lido.blocos, S.corridas);
        const muda = j.achadas.filter(a => a.muda);
        p.innerHTML = `<p><b>${lido.blocos.size}</b> FS lido(s):
            <span class="pilula lar">${j.achadas.length} com corrida no sistema</span>
            ${muda.length ? `<span class="pilula"><b class="txt-verde">${muda.length}</b> vão receber as OPs</span>` : ''}
            ${j.semCorrida.length ? `<span class="pilula" title="Nenhuma corrida com este FS (preencha o FS na ficha da corrida e busque de novo)">${j.semCorrida.length} sem corrida: ${esc(j.semCorrida.map(b => b.fs).join(', '))}</span>` : ''}</p>
          ${lido.escondidas ? `<div class="faixa lar">A página avisou que <b>${lido.escondidas}</b> OP(s) não apareceram por causa da busca: limpe a busca no outro sistema e copie de novo.</div>` : ''}
          ${j.achadas.length ? `<div class="tab-wrap" style="max-height:38vh;overflow:auto"><table class="tab"><thead><tr><th>FS</th><th>Corrida</th><th>Liga</th><th>OPs dos produtos</th><th></th></tr></thead><tbody>
            ${j.achadas.map(a => `<tr><td><b>${esc(a.bloco.fs)}</b></td><td>${esc(numeroCorrida(a.corrida))}</td><td>${esc(a.corrida.liga || '')}${a.bloco.liga && !mesmaLiga(S.ligas, a.bloco.liga, a.corrida.liga) ? ` <span class="txt-amar" title="No histórico: ${esc(a.bloco.liga)}">≠ ${esc(a.bloco.liga)}</span>` : ''}</td>
              <td>${esc(a.ops.join(' / '))}</td><td>${a.muda ? '<span class="tag info">atualiza</span>' : '<span class="mut">igual</span>'}</td></tr>`).join('')}
            </tbody></table></div>` : ''}`;
      };
      ligarLeitura(el, { ler: lerDaApi, aoLer: r => { lido = r; prev(); }, aoColar: s => { lido = lerHistoricoFs(s); prev(); } });
    },
    botoes: [{ texto: 'Cancelar' }, { texto: 'Trazer para o sistema', cls: 'pri', acao: async () => {
      if (!lido.blocos.size) { aviso('Nenhuma corrida lida ainda.', 'erro'); return false; }
      const j = juntarComCorridas(lido.blocos, S.corridas);
      const ops = j.achadas.filter(a => a.muda).map(a => ({ col: COL.corridas, id: a.corrida.id, dados: { ...semMeta(a.corrida), opsProdutos: a.ops, produtos: a.bloco.produtos } }));
      if (!ops.length) { aviso('Nada para atualizar: as corridas já têm essas OPs.'); return; }
      try { await banco.emLote(ops); }
      catch (e) { console.error(e); aviso('Não consegui gravar (' + e.message + ').', 'erro'); return false; }
      aviso(`OPs dos produtos: ${ops.length} corrida(s) atualizada(s)${j.semCorrida.length ? `; ${j.semCorrida.length} FS sem corrida no sistema` : ''}.`);
    } }],
  });
}
