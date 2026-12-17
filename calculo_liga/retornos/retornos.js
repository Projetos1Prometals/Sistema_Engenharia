// =====================================================================
//  calculo_liga/retornos/retornos.js — tela Retornos
//  Análise do laboratório (PDF) e saldo de cada retorno.
// =====================================================================
import * as banco from '../../comum/banco.js?v=2.1.31';
import { aviso, janela, esc, num, fmtKg, fmtData, icone, podeEditar, endereco, filtroDaTela } from '../../comum/casca.js?v=2.1.31';
import { LAB_1, LAB_2, LAB_FORA, LAB_TODOS, valorLab, numLab, ehND, COL, mesmaLiga, codigoRetornoDaCorrida, temAnalise, anoCorrida } from '../calculo.js?v=2.1.31';
import { lerLaudo, lerLaudoOuAvisar } from '../laudo.js?v=2.1.31';
import { criarCertificadosAuto, certsDoRetorno, certIntocado, opsAnaliseNosCerts, semMetaCert, COL_CERTS } from '../../certificados/auto.js?v=2.1.31';
import { S, C, ED, ligaDe, semMeta, ent, entNum, optLigas, fmtComp, url, iniciarTela, aoMudarDados } from '../base_liga.js?v=2.1.31';
import { htmlLeitura, ligarLeitura } from '../../comum/api_prometals.js?v=2.1.31';
import { lerPatio, lerDaApi, juntarComRetornos, manualValendo } from '../patio.js?v=2.1.31';

const f = filtroDaTela('retornos', { liga: '', q: '' });   // mostra sempre todos (os chips Com saldo, Sem peso, Sem análise e Zerados saíram a pedido do usuário, 2026-12-10)
// Pátio de sucata e retorno (o outro sistema): S.patio = última lista lida (eng_config/patio; patio.js), lida em base_liga.js.
// Com ela, o saldo é o do pátio (menos o que as corridas fundidas depois usaram): um estoque só.
iniciarTela({ tela: 'retornos', trilha: ['Cálculo de Liga', 'Retornos'], desenhar });

const fmtQuando = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };

function desenhar() {
  C.innerHTML = `
    <div class="cab">
      <div class="cresce"><h1 class="titulo">Retornos</h1><p class="sub">Análise do laboratório e saldo de cada retorno. Com a lista do pátio, o saldo é o que está no pátio (menos o que as corridas lançadas depois usaram).</p></div>
      <button class="btn so-ed" id="btPatio" title="Lista do pátio de sucata e retorno (outro sistema): onde está cada retorno e quanto pesa">${icone('baixar')} Atualizar do pátio</button>
      <button class="btn pri so-ed" id="btNovoRet">${icone('mais')} Novo retorno</button>
    </div>
    <div class="kpis" id="kpis"></div>
    <div class="cartao livre"><div class="corpo" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <select class="ent" id="fLiga" style="width:auto;min-width:150px">${optLigas(f.liga, 'Todas as ligas')}</select>
      <div class="busca">${icone('busca')}<input class="ent" id="fq" placeholder="Buscar código, liga, relatório ou recipiente…" value="${esc(f.q)}"></div>
      <span class="cresce"></span><span class="mut" id="patioInfo" style="font-size:12.5px"></span>
    </div></div>
    <div class="cartao"><div class="tab-wrap" id="tabela"></div></div>
    <div id="patioSem"></div>`;
  C.querySelector('#btPatio').onclick = atualizarDoPatio;
  C.querySelector('#btNovoRet').onclick = () => editarRetorno(null);
  C.querySelector('#fLiga').onchange = e => { f.liga = e.target.value; atualizar(); };
  C.querySelector('#fq').oninput = e => { f.q = e.target.value; atualizar(); };
  C.querySelector('#tabela').onclick = e => { const tr = e.target.closest('tr[data-cod]'); if (tr) editarRetorno(S.retPorCod.get(tr.dataset.cod)); };

  function atualizar() {
    const linhas = S.retornos.map(r => ({ r, s: S.saldos.get(r.codigo) || { verificado: 0, usado: 0, saldo: 0, baixaPlanilha: 0, usos: [] } }));
    const comSaldo = linhas.filter(x => x.s.saldo > 0.05);
    const semPeso = linhas.filter(x => !(+x.r.kgVerificado));
    const semAnalise = linhas.filter(x => !temAnalise(x.r.analise));
    const kpi = (n, rot, cls) => `<div class="kpi ${cls}"><b>${n}</b><span>${rot}</span></div>`;
    C.querySelector('#kpis').innerHTML =
      kpi(comSaldo.length, 'Retornos com saldo', 'verde') +
      `<div class="kpi lar"><b>${fmtKg(comSaldo.reduce((s, x) => s + x.s.saldo, 0))}</b><span>Kg em saldo</span></div>` +
      kpi(semPeso.length, 'Sem peso verificado', 'amar') +
      kpi(semAnalise.length, 'Sem análise', 'verm');
    // pátio: onde está cada retorno e quanto pesa lá (soma dos recipientes)
    const patio = S.patio, pt = S.patioJunto;
    const noPatio = r => pt && pt.porRetorno.get(r.codigo);
    const q = f.q.trim().toLowerCase();
    let lista = linhas.filter(x => {
      if (f.liga && !mesmaLiga(S.ligas, x.r.liga, f.liga)) return false;
      const p = noPatio(x.r);
      if (q && ![x.r.codigo, x.r.liga, x.r.relatorio, ...(p ? p.itens.map(i => i.recipiente + ' ' + i.endereco) : [])].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
    // Em sequência do nº da corrida que gerou o retorno (ano e nº anual, maior primeiro), como a lista de Corridas.
    // A corrida: a ligada (corridaId / retornoGerado) ou a de mesmo nº refratário + anual (retornos da planilha).
    const porId = new Map(S.corridas.map(c => [c.id, c]));
    const porGerado = new Map(S.corridas.filter(c => c.retornoGerado).map(c => [c.retornoGerado, c]));
    const porNumero = new Map();
    S.corridas.forEach(c => { const k = `${c.refratario}-${c.anual}`, o = porNumero.get(k); if (!o || +anoCorrida(c) > +anoCorrida(o)) porNumero.set(k, c); });
    const chave = r => {
      const m = String(r.codigo).match(/^\s*(\d+)\s*-\s*(\d+)/);
      const ref = r.corridaRef && r.corridaRef.anual ? r.corridaRef : m ? { refratario: +m[1], anual: +m[2] } : null;
      const c = porId.get(r.corridaId) || porGerado.get(r.codigo) || (ref && porNumero.get(`${ref.refratario}-${ref.anual}`));
      return { ano: c ? +anoCorrida(c) || 0 : 0, anual: c ? +c.anual || 0 : ref ? +ref.anual : 0 };
    };
    const ch = new Map(lista.map(x => [x.r, chave(x.r)]));
    lista.sort((a, b) => { const A = ch.get(a.r), B = ch.get(b.r); return B.ano - A.ano || B.anual - A.anual || String(b.r._em || '').localeCompare(String(a.r._em || '')); });
    const els = ['C', 'Si', 'Mn', 'Cr', 'Mo', 'Ni', 'V'];   // na ordem do laboratório
    C.querySelector('#tabela').innerHTML = !lista.length ? `<div class="vazio">${S.retornos.length ? 'Nenhum retorno com esses filtros.' : 'Nenhum retorno cadastrado. Importe a planilha em Configurações ou clique em Novo retorno.'}</div>` : `
      <table class="tab"><thead><tr><th>Retorno</th><th>Liga</th><th class="dir">Verificado (kg)</th><th class="dir">Usado (kg)</th><th class="dir">Saldo (kg)</th>${pt ? '<th>No pátio</th>' : ''}${els.map(e => `<th class="cen">${e}</th>`).join('')}<th>Relatório</th></tr></thead><tbody>
      ${lista.map(({ r, s }) => `<tr class="clic" data-cod="${esc(r.codigo)}">
        <td><b>${esc(r.codigo)}</b></td><td><span class="pilula lar">${esc(r.liga || '')}</span></td>
        <td class="dir num">${+r.kgVerificado ? fmtKg(r.kgVerificado) : '<span class="txt-amar">pesar</span>'}</td>
        <td class="dir num mut">${fmtKg(s.usado + s.baixaPlanilha) || '0'}</td>
        <td class="dir num"><b class="${s.saldo > 0.05 ? 'txt-verde' : s.saldo < -0.05 ? 'txt-verm' : 'mut'}">${fmtKg(s.saldo)}</b></td>
        ${pt ? `<td style="white-space:nowrap">${celPatio(noPatio(r), r, s)}</td>` : ''}
        ${els.map(e => `<td class="cen num">${(r.analiseTexto || {})[e] ? esc(valorLab(r, e)) : r.analise && r.analise[e] != null ? fmtComp(r.analise[e]) : ''}</td>`).join('')}
        <td class="mut">${esc(r.relatorio || '')}</td></tr>`).join('')}
      </tbody></table>`;
    // linha do pátio no cartão dos filtros + quadro do que está no pátio sem retorno no sistema (e a sucata)
    C.querySelector('#patioInfo').innerHTML = !patio ? 'Pátio: nenhuma lista lida ainda.'
      : `Pátio lido em <b>${esc(fmtQuando(patio.em))}</b> · ${(patio.recipientes || []).length} recipiente(s) · ${pt.porRetorno.size} retorno(s) encontrado(s)`;
    C.querySelector('#patioSem').innerHTML = pt && pt.semRetorno.length ? quadroSemRetorno(pt.semRetorno) : '';
  }

  aoMudarDados(() => { atualizar(); escreverComoNoLaudo(); });
  atualizar();
  escreverComoNoLaudo();
}

// Retornos com PDF lido antes de guardarmos a escrita do laudo ("0,0090", "ND"): relê o PDF anexado, uma vez por retorno.
// Só completa a escrita (os números não mudam) e leva para os certificados que seguem o retorno.
let releu = false;
async function escreverComoNoLaudo() {
  const falta = r => r && r.laudo && r.laudo.chave && !r.analiseTexto && temAnalise(r.analise);
  if (releu || !ED || !S.servidor.retornos || !S.servidor.corridas || !S.retornos.some(falta)) return;
  releu = true;
  let certs = [];
  if (podeEditar('certificados')) try { certs = await banco.lerColecao(COL_CERTS); } catch (e) { console.warn('certificados', e); return; }
  for (const cod of S.retornos.filter(falta).map(r => r.codigo)) {
    try {
      const chave = S.retPorCod.get(cod).laudo.chave;
      const blob = await banco.lerArquivo(chave);
      if (!blob) continue;
      const lido = await lerLaudo(blob);
      const r = S.retPorCod.get(cod);
      if (!falta(r) || r.laudo.chave !== chave) continue;   // mudou enquanto lia
      const analiseTexto = {};
      for (const e of LAB_TODOS) { const t = lido.analiseTexto[e], n = r.analise[e] ?? null; if (t && numLab(t) === n) analiseTexto[e] = t; }
      const ret = { ...semMeta(r), analiseTexto };
      await banco.emLote([{ col: COL.retornos, id: r.id, dados: ret }, ...opsAnaliseNosCerts(cod, ret, { certs, corridas: S.corridas, retornos: S.retornos }, banco)]);
    } catch (e) { console.warn('escrita do laudo', cod, e); }   // sem internet: tenta na próxima vez que abrir a tela
  }
}

// Célula "No pátio": recipientes (endereço) e kg lá; o saldo = isso − o que corridas lançadas depois da leitura usaram
function celPatio(p, r, s) {
  const depois = s.usadoDepois ? ` <span class="mut" title="Usado por corridas lançadas depois da leitura do pátio">− ${fmtKg(s.usadoDepois)} depois</span>` : '';
  if (s.patioManual) return `<span class="pilula" title="Peso digitado à mão em ${esc(fmtQuando(s.patioManual.em))}; vale até a próxima leitura do pátio">à mão</span> <b class="num">${fmtKg(s.patioManual.kg)}</b>${depois}`;
  if (!p) return `<span class="mut">—</span>${depois}`;
  const pil = p.itens.map(i => `<span class="pilula" title="${esc(`${i.tipo} · ${i.liga} · ${i.lote} · ${fmtKg(i.kg)} kg${i.dono ? ' · ' + i.dono : ''}`)}">${esc(i.recipiente)}${i.endereco ? ' · ' + esc(i.endereco) : ''}</span>`).join(' ');
  return `${pil} <b class="num">${fmtKg(p.kg)}</b>${depois}`;
}

// Quadro à parte: lotes do pátio que não são de nenhum retorno do sistema (sucata, "Sem lote", "3º LOTE", lote sem retorno)
function quadroSemRetorno(itens) {
  const ord = [...itens].sort((a, b) => (a.sucata - b.sucata) || String(a.liga).localeCompare(String(b.liga), 'pt', { numeric: true }) || a.recipiente.localeCompare(b.recipiente, 'pt', { numeric: true }));
  const tot = new Map();
  ord.forEach(i => { const k = (i.sucata ? 'Sucata ' : 'Retorno ') + i.liga; tot.set(k, (tot.get(k) || 0) + i.kg); });
  return `<div class="cartao"><h2>No pátio sem retorno no sistema · sucata<span class="cresce"></span><span class="mut" style="text-transform:none;letter-spacing:0;font-weight:500">${ord.length} lote(s) · ${fmtKg(ord.reduce((s, i) => s + i.kg, 0))} kg — só consulta</span></h2>
    <div class="corpo" style="display:flex;gap:6px;flex-wrap:wrap">${[...tot].map(([k, kg]) => `<span class="pilula ${k.startsWith('Sucata') ? '' : 'lar'}">${esc(k)}: <b>${fmtKg(kg)} kg</b></span>`).join('')}</div>
    <div class="tab-wrap"><table class="tab"><thead><tr><th>Recipiente</th><th>Endereço</th><th>Tipo</th><th>Liga</th><th>Lote</th><th>Dono</th><th class="dir">Peso (kg)</th></tr></thead><tbody>
    ${ord.map(i => `<tr><td><b>${esc(i.recipiente)}</b></td><td>${esc(i.endereco)}</td><td>${esc(i.tipo)}</td><td>${esc(i.liga)}</td><td>${esc(i.lote)}</td><td>${esc(i.dono)}</td><td class="dir num">${fmtKg(i.kg)}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

// Atualizar do pátio: lista lida pela API (de reserva, copiada da tela do pátio, modo lista). Grava a lista em eng_config/patio e
// preenche o kg verificado dos retornos ainda sem peso (kg do pátio + o que já saiu deles).
function atualizarDoPatio() {
  let lido = { recipientes: [], itens: [] };
  const plano = () => {
    const j = juntarComRetornos(lido.itens, S.retornos, S.ligas);
    const pesar = [];
    for (const [cod, p] of j.porRetorno) {
      const r = S.retPorCod.get(cod);
      if (!r || +r.kgVerificado || !(p.kg > 0)) continue;
      const s = S.saldos.get(cod) || { usado: 0, baixaPlanilha: 0 };
      pesar.push({ r, kg: Math.round((p.kg + s.usado + (+r.baixaPlanilha || 0)) * 10) / 10, patio: p.kg });
    }
    return { ...j, pesar };
  };
  janela({
    titulo: 'Atualizar do pátio de sucata e retorno', larga: true,
    html: htmlLeitura([
      'No sistema do pátio, abra o <b>modo lista</b>.',
      'Clique na lista, dê <b>Ctrl+A</b> (ou selecione a tabela inteira com o mouse) e <b>Ctrl+C</b>.',
      'Clique na caixa abaixo e dê <b>Ctrl+V</b>. Cole a lista <b>inteira</b>.',
    ], '<textarea class="ent" id="ptTexto" rows="6" placeholder="Cole aqui a lista do pátio…"></textarea>') + '<div id="ptPrev"></div>',
    aoAbrir: el => {
      const t = el.querySelector('#ptTexto');
      const prev = () => {
        const p = el.querySelector('#ptPrev');
        if (!lido.daApi && !t.value.trim()) { p.innerHTML = ''; return; }
        if (!lido.itens.length) { p.innerHTML = lido.daApi ? '<div class="faixa lar">O pátio não devolveu nenhum lote. Nada será mudado.</div>' : '<div class="faixa verm">Não achei recipientes com lotes (BER-001, TAM-001, BAG-001…) no que foi colado. Use o modo lista e copie a tabela inteira.</div>'; return; }
        const x = plano();
        p.innerHTML = `<p><b>${lido.recipientes.length}</b> recipiente(s), <b>${lido.itens.length}</b> lote(s):
            <span class="pilula lar">${x.porRetorno.size} retorno(s) do sistema</span>
            <span class="pilula">${x.semRetorno.length} sem retorno / sucata</span>
            ${x.pesar.length ? `<span class="pilula"><b class="txt-verde">${x.pesar.length}</b> sem peso vão receber o peso</span>` : ''}</p>
          ${x.pesar.length ? `<div class="tab-wrap" style="max-height:34vh;overflow:auto"><table class="tab"><thead><tr><th>Retorno</th><th>Liga</th><th class="dir">No pátio (kg)</th><th class="dir">Kg verificado que vai ficar</th></tr></thead><tbody>
            ${x.pesar.map(w => `<tr><td><b>${esc(w.r.codigo)}</b></td><td>${esc(w.r.liga || '')}</td><td class="dir num">${fmtKg(w.patio)}</td><td class="dir num">${fmtKg(w.kg)}${w.kg !== w.patio ? ' <span class="mut" title="o que já saiu em corridas + o que está no pátio">(já usado + pátio)</span>' : ''}</td></tr>`).join('')}
            </tbody></table></div>` : '<p class="mut">Nenhum retorno sem peso para preencher.</p>'}
          <p class="mut" style="font-size:12.5px">O saldo de cada retorno passa a ser o que está no pátio, e o retorno que não estiver nela fica com saldo 0. O kg verificado de quem já tem peso não muda.</p>`;
      };
      ligarLeitura(el, { ler: lerDaApi, aoLer: r => { lido = r; prev(); }, aoColar: s => { lido = lerPatio(s); prev(); } });
    },
    botoes: [{ texto: 'Cancelar' }, { texto: 'Trazer para o sistema', cls: 'pri', acao: async () => {
      if (!lido.itens.length) { aviso('Nenhum lote do pátio lido ainda.', 'erro'); return false; }
      const x = plano();
      const ops = [{ col: COL.config, id: 'patio', dados: { em: lido.em || new Date().toISOString(), recipientes: lido.recipientes.map(({ itens, ...r }) => r), itens: lido.itens } }];
      x.pesar.forEach(w => ops.push({ col: COL.retornos, id: w.r.id, dados: { ...semMeta(w.r), kgVerificado: w.kg } }));
      try { await banco.emLote(ops); }
      catch (e) { console.error(e); aviso('Não consegui gravar (' + e.message + ').', 'erro'); return false; }
      aviso(`Pátio lido: ${x.porRetorno.size} retorno(s) encontrado(s)${x.pesar.length ? `, ${x.pesar.length} recebeu(ram) o peso` : ''}.`);
    } }],
  });
}

// PDF do laboratório guardado com o retorno: banco.salvarArquivo(r.laudo.chave) — eng_arquivos/laudo_…
async function abrirLaudo(laudo) {
  // a janela abre já no clique, senão o navegador bloqueia como "pop-up"
  const w = window.open('', '_blank');
  if (w) w.document.write('<p style="font:14px Arial;padding:20px">Abrindo o PDF do laboratório…</p>');
  try {
    const blob = laudo.arquivo || await banco.lerArquivo(laudo.chave);
    if (!blob) throw new Error('arquivo não encontrado');
    const u = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    if (w) w.location.href = u;
    else { const a = document.createElement('a'); a.href = u; a.download = laudo.nome || 'laudo.pdf'; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  } catch (e) {
    if (w) w.close();
    aviso('Não consegui abrir o PDF: ' + e.message, 'erro');
  }
}

// Excluir: só o arquivo e a composição (o retorno continua, para ler o PDF certo) ou o retorno inteiro.
// aoTerminar() fecha a janela do retorno. Pedido do usuário, 2026-12-17.
async function perguntarExcluir(r, usado, aoTerminar) {
  const comCerts = podeEditar('certificados');
  let dados = { certs: [], corridas: S.corridas, retornos: S.retornos };
  if (comCerts) try { dados.certs = await banco.lerColecao(COL_CERTS); } catch (e) { console.warn('certificados', e); }
  const seguem = certsDoRetorno(r.codigo, dados);
  const vazios = seguem.filter(c => certIntocado(c, S.corridas)), cheios = seguem.filter(c => !vazios.includes(c));
  const nomes = l => l.map(c => `<b>${esc(c.aba || c.corrida || 'certificado')}</b>`).join(', ');
  const temArquivo = !!r.laudo || temAnalise(r.analise);
  const apagarPdf = () => { if (r.laudo && r.laudo.chave) banco.apagarArquivo(r.laudo.chave).catch(e => console.warn('PDF do laboratório', e)); };
  const gravar = async (ops, msg) => {
    try { await banco.emLote(ops); } catch (e) { console.error(e); aviso('Não consegui excluir (' + e.message + ').', 'erro'); return false; }
    apagarPdf(); aviso(msg); aoTerminar();
  };
  janela({
    titulo: 'Excluir — retorno ' + r.codigo,
    html: `${temArquivo ? `<p style="margin-top:0"><b>Só o arquivo e a composição:</b> apaga o PDF do laboratório, a análise e o nº do relatório. O retorno continua (peso, uso nas corridas), pronto para ler o PDF certo.${seguem.length ? ` A análise também sai de ${nomes(seguem)}; com o PDF certo, ela volta para o mesmo certificado.` : ''}</p>` : ''}
      ${usado ? '<p class="mut">O retorno inteiro não pode ser excluído: já foi usado em corridas.</p>'
        : `<p><b>O retorno inteiro:</b> apaga o retorno ${esc(r.codigo)}, com peso e análise.${vazios.length ? ` Sai junto o certificado automático ainda em branco: ${nomes(vazios)}.` : ''}${cheios.length ? ` Continua o certificado já preenchido: ${nomes(cheios)}.` : ''}</p>`}`,
    botoes: [
      { texto: 'Cancelar' },
      ...(!usado ? [{ texto: 'O retorno inteiro', cls: 'perigo', acao: () => gravar(
        [{ col: COL.retornos, id: r.id, apagar: true }, ...vazios.map(c => ({ col: COL_CERTS, id: c.id, apagar: true }))], 'Retorno ' + r.codigo + ' excluído.') }] : []),
      ...(temArquivo ? [{ texto: 'Só o arquivo e a composição', cls: 'pri', acao: () => {
        const ret = { ...semMeta(r), analise: {}, relatorio: '' }; delete ret.laudo; delete ret.analiseTexto;
        return gravar([{ col: COL.retornos, id: r.id, dados: ret }, ...opsAnaliseNosCerts(r.codigo, {}, dados, banco)], 'Arquivo e composição apagados do retorno ' + r.codigo + '.');
      } }] : []),
    ],
  });
}

// Depois de salvar o retorno: a análise vai para os certificados que o seguem e, se não houver nenhum, um é criado.
// antes = { codigo, retornos } de antes de salvar, quando o código mudou (senão null). Devolve os certificados criados.
async function levarAosCertificados(ret, mudouAnalise, antes) {
  let certs = await banco.lerColecao(COL_CERTS);
  const ops = [];
  if (antes) for (const c of certsDoRetorno(antes.codigo, { certs, corridas: S.corridas, retornos: antes.retornos })) {
    // código trocado: o certificado em branco sai (nasce outro com o nº certo); o preenchido passa a seguir o código novo
    if (certIntocado(c, S.corridas)) { ops.push({ col: COL_CERTS, id: c.id, apagar: true }); certs = certs.filter(x => x !== c); }
    else { c.retorno = ret.codigo; ops.push({ col: COL_CERTS, id: c.id, dados: semMetaCert(c) }); }
  }
  const retornos = [...S.retornos.filter(x => x.id !== ret.id && !(antes && x.codigo === antes.codigo)), ret];
  if (mudouAnalise || antes) ops.push(...opsAnaliseNosCerts(ret.codigo, ret, { certs, corridas: S.corridas, retornos }, banco));
  if (ops.length) await banco.emLote(ops);
  return temAnalise(ret.analise) ? criarCertificadosAuto({ retornos: [ret], certs, corridas: S.corridas, ligas: S.ligas }, banco) : [];
}

// Tabela da análise no padrão do laudo (duas partes; B e Mg só quando têm valor)
function tabelaLab(r) {
  const rot = (pt, en) => `<td><b>${pt}</b><br><small class="mut">${en}</small></td>`;
  const parte = els => `<div class="tab-wrap"><table class="tab tab-comp tab-lab"><thead><tr><th>Composição (%peso)</th>${els.map(e => `<th class="cen">${e}</th>`).join('')}</tr></thead><tbody>
    <tr>${rot('Especificado', 'Specification')}${els.map(() => '<td class="cen mut">-</td>').join('')}</tr>
    <tr>${rot('Resultado', 'Result')}${els.map(e => `<td>${ent(`data-el="${e}" autocomplete="off"`, valorLab(r, e))}</td>`).join('')}</tr></tbody></table></div>`;
  return parte(LAB_1) + parte([...LAB_2, ...LAB_FORA.filter(e => valorLab(r, e))]) + '<p class="mut" style="font-size:12px;margin:4px 0 0">ND: Não Detectado / Not Detected</p>';
}

function editarRetorno(r) {
  const novo = !r;
  let pdfNovo = null;            // PDF lido nesta janela: só é guardado ao Salvar
  let laudo = r && r.laudo ? { ...r.laudo } : null;   // o que vai gravado no retorno (null = sem PDF)
  r = r || { codigo: '', liga: '', analise: {}, kgVerificado: '', relatorio: '', obs: '' };
  const s = S.saldos.get(r.codigo) || { usos: [], usado: 0, saldo: 0, baixaPlanilha: 0 };
  const usado = !novo && s.usos.length > 0;
  const jan = janela({
    titulo: novo ? 'Novo retorno' : 'Retorno ' + r.codigo,
    larga: true,
    html: `<div class="linha-campos">
        <label class="campo">Código${ent(`id="rCod" placeholder="ex.: 33-226-CRK" ${usado ? 'readonly title="Já usado em corridas: o código não pode mudar"' : ''}`, r.codigo)}</label>
        <label class="campo">Liga<select class="ent" id="rLiga">${optLigas(r.liga)}${r.liga && !ligaDe(r.liga) ? `<option selected>${esc(r.liga)}</option>` : ''}</select></label>
        <label class="campo">Nº relatório de ensaio${ent('id="rRel"', r.relatorio)}</label>
        <label class="campo">Kg verificado${entNum('id="rKg"', r.kgVerificado || '')}</label>
      </div>
      ${!novo && S.patio ? (() => {
        // Peso no pátio: vem da lista do pátio e pode ser mudado à mão (romaneio que mexeu)
        const man = manualValendo(r, S.patio) ? r.patioManual : null;
        const kgP = man ? +man.kg || 0 : (s.patio ? s.patio.kg : 0);
        const de = man ? `digitado à mão em ${esc(fmtQuando(man.em))} — vale até a próxima leitura do pátio` : `da lista do pátio de ${esc(fmtQuando(S.patio.em))}${s.patio ? '' : ' (não está lá)'}`;
        return `<div class="linha-campos" style="align-items:flex-end;margin-top:6px">
          <label class="campo" style="max-width:180px">No pátio (kg)${entNum(`id="rPatio" title="O romaneio mexeu e a lista do pátio ainda não foi lida de novo: digite o peso que está lá" data-orig="${kgP}"`, kgP)}</label>
          ${man ? `<button class="btn peq so-ed" id="btVoltarPatio" type="button">Voltar à lista do pátio</button>` : ''}
          <span class="mut" id="rPatioDe" style="font-size:12.5px;padding-bottom:8px">${de}</span>
        </div>`;
      })() : ''}
      ${+r.baixaPlanilha ? `<p class="mut">Baixa que já vinha da planilha (coluna "Utilizado"): <b>${fmtKg(r.baixaPlanilha)} kg</b>.</p>` : ''}
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:16px 0 6px">
        <h4 style="margin:0">Análise do laboratório (%)</h4>
        <label class="btn peq pri so-ed" title="Lê o PDF do certificado de análise (Priner) e preenche a análise e o nº do relatório">${icone('subir')} Ler PDF do laboratório…<input type="file" id="arqLaudo" accept="application/pdf,.pdf" class="oculto"></label>
        <span class="mut" id="stLaudo" style="font-size:12.5px"></span>
        <span id="certsDoRet"></span>
        <span id="pdfDoRet"></span>
        <span id="tirarBox"></span>
      </div>
      <div id="boxAnalise">${tabelaLab(r)}</div>
      <label class="campo" style="margin-top:12px">Observações<textarea class="ent" id="rObs">${esc(r.obs || '')}</textarea></label>
      ${!novo ? `<h4 style="margin:16px 0 6px">Uso nas corridas</h4>${s.usos.length ? `<table class="tab"><thead><tr><th>Corrida</th><th>Data</th><th class="dir">Solicitado (kg)</th><th class="dir">Recarga (kg)</th></tr></thead><tbody>
        ${s.usos.map(u => `<tr><td><a href="${url('ficha_corrida', { id: u.corridaId })}">${esc(u.numero)}</a></td><td>${fmtData(u.data)}</td><td class="dir num">${fmtKg(u.kg)}</td><td class="dir num">${u.recarga ? fmtKg(u.recarga) : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="mut">Ainda não usado em corridas do sistema.</p>'}
        <p><b>Saldo: ${fmtKg(s.saldo)} kg</b></p>` : ''}`,
    soLeitura: !ED,
    botoes: [
      ...(!novo ? [{ texto: icone('lixo') + ' Excluir…', cls: 'perigo', esquerda: true, acao: () => {
        if (usado && !r.laudo && !temAnalise(r.analise)) { aviso('Este retorno já foi usado em corridas; não dá para excluir.', 'erro'); return false; }
        perguntarExcluir(r, usado, () => jan.fechar());
        return false;   // esta janela só fecha se excluir mesmo
      } }] : []),
      { texto: 'Cancelar' },
      { texto: 'Salvar', cls: 'pri', acao: el => {
        const codigo = el.querySelector('#rCod').value.trim();
        if (!codigo) { aviso('Informe o código do retorno.', 'erro'); return false; }
        const id = banco.idSeguro(codigo);
        if ((novo || id !== r.id) && S.retornos.some(x => x.id === id)) { aviso('Já existe um retorno com esse código.', 'erro'); return false; }
        // números para as contas + a escrita do laudo ("0,0090", "ND") para a tela e o certificado
        const analise = {}, analiseTexto = {}, invalidos = [];
        el.querySelectorAll('[data-el]').forEach(i => {
          const t = i.value.trim().replace('.', ','), e = i.dataset.el, v = numLab(t);
          if (!t || t === '-') return;
          if (ehND(t)) analiseTexto[e] = 'ND';
          else if (v != null) { analise[e] = v; analiseTexto[e] = t.replace(/\s/g, ''); }
          else invalidos.push(`${e} "${i.value}"`);
        });
        if (invalidos.length) { aviso('Valor inválido na análise: ' + invalidos.join(', ') + '. Use um número ou ND.', 'erro'); return false; }
        const dados = { ...semMeta(r), codigo, liga: el.querySelector('#rLiga').value, relatorio: el.querySelector('#rRel').value.trim(),
          kgVerificado: num(el.querySelector('#rKg').value) || 0, analise, analiseTexto, obs: el.querySelector('#rObs').value, origem: r.origem || 'sistema' };
        if (laudo) dados.laudo = { chave: laudo.chave, nome: laudo.nome, tamanho: laudo.tamanho, em: laudo.em }; else delete dados.laudo;
        const ip = el.querySelector('#rPatio');
        if (ip && ip.dataset.voltar) delete dados.patioManual;
        else if (ip && num(ip.value) != null && num(ip.value) !== num(ip.dataset.orig)) dados.patioManual = { kg: num(ip.value), em: new Date().toISOString() };
        // retorno digitado de novo para uma corrida do sistema volta a ficar ligado a ela
        const cor = !dados.corridaId && S.corridas.find(c => c.retornoGerado === codigo);
        if (cor) { dados.corridaId = cor.id; dados.corridaRef = { refratario: cor.refratario, anual: cor.anual }; }
        const antes = !novo && codigo !== r.codigo ? { codigo: r.codigo, retornos: S.retornos.slice() } : null;
        if (antes) delete dados.certificadoAuto;
        const mudouAnalise = LAB_TODOS.some(e => valorLab(dados, e) !== valorLab(r, e));
        if (!novo && id !== r.id) banco.apagar(COL.retornos, r.id);
        banco.salvar(COL.retornos, id, dados);
        aviso('Retorno ' + codigo + ' salvo.');
        // o PDF do laboratório vai em seguida (pode levar alguns segundos); o antigo só é apagado depois
        const chaveAntiga = r.laudo && r.laudo.chave;
        if (pdfNovo && laudo) banco.salvarArquivo(laudo.chave, pdfNovo)
          .then(() => { if (chaveAntiga && chaveAntiga !== laudo.chave) return banco.apagarArquivo(chaveAntiga); })
          .catch(e => aviso('O retorno foi salvo, mas o PDF do laboratório não: ' + e.message + '. Leia o PDF de novo.', 'erro'));
        else if (!laudo && chaveAntiga) banco.apagarArquivo(chaveAntiga).catch(e => console.warn('PDF do laboratório', e));
        // retorno com análise ganha o seu certificado ou atualiza o que já existe (certificados/auto.js)
        if (podeEditar('certificados') && (mudouAnalise || antes || temAnalise(analise))) levarAosCertificados({ ...dados, id }, mudouAnalise, antes)
          .then(novos => { if (novos.length) aviso('Retorno ' + codigo + ' salvo e certificado criado (Certificados → ' + novos[0].aba + ').'); })
          .catch(e => console.warn('certificado automático', e));
      } },
    ],
    aoAbrir: el => {
      const ip = el.querySelector('#rPatio');
      const btV = el.querySelector('#btVoltarPatio');
      if (ip) ip.oninput = () => { delete ip.dataset.voltar; el.querySelector('#rPatioDe').textContent = 'peso que está no pátio agora; vale ao Salvar, até a próxima leitura do pátio'; };
      if (btV) btV.onclick = () => { ip.dataset.voltar = '1'; ip.value = fmtKg(s.patio ? s.patio.kg : 0); el.querySelector('#rPatioDe').textContent = 'ao Salvar, volta a valer a lista do pátio'; };
      // Certificados que seguem a análise deste retorno (o escolhido no certificado ou o da corrida ligada)
      if (!novo) banco.lerColecao(COL_CERTS).then(certs => {
        const ligados = certsDoRetorno(r.codigo, { certs, corridas: S.corridas, retornos: S.retornos });
        const box = el.querySelector('#certsDoRet');
        if (box && ligados.length) box.innerHTML = `<span class="mut" style="font-size:12.5px">A análise também vai para:</span> ` + ligados.map(c => `<a class="pilula lar" href="${endereco('certificados/certificado', { id: c.id })}">${icone('certificado')} ${esc(c.aba || c.corrida || 'certificado')}</a>`).join(' ');
      }).catch(e => console.warn('certificados', e));
      // PDF do laboratório anexado: abre ao clicar. "Tirar arquivo e composição" limpa o PDF, a análise e o nº do relatório (vale ao Salvar)
      const temNaTela = () => !!laudo || [...el.querySelectorAll('[data-el]')].some(i => i.value.trim());
      const pintarPdf = () => {
        el.querySelector('#pdfDoRet').innerHTML = !laudo ? '' :
          `<span class="mut" style="font-size:12.5px">PDF:</span> <a class="pilula" href="#" id="abrirPdf" title="Abrir o PDF do laboratório${laudo.nome ? ' (' + esc(laudo.nome) + ')' : ''}">${icone('documento')} ${esc(laudo.nome || 'PDF do laboratório')}</a>`;
        el.querySelector('#tirarBox').innerHTML = ED && temNaTela() ? `<button type="button" class="btn peq so-ed" id="tirarPdf" title="Arquivo errado? Tira o PDF, a composição e o nº do relatório (vale ao Salvar)">${icone('lixo')} Tirar arquivo e composição</button>` : '';
        const a = el.querySelector('#abrirPdf');
        if (a) a.onclick = ev => { ev.preventDefault(); abrirLaudo(pdfNovo ? { ...laudo, arquivo: pdfNovo } : laudo); };
        const t = el.querySelector('#tirarPdf');
        if (t) t.onclick = () => {
          laudo = null; pdfNovo = null;
          el.querySelectorAll('[data-el]').forEach(i => { i.value = ''; });
          el.querySelector('#rRel').value = '';
          el.querySelector('#stLaudo').innerHTML = 'Arquivo e composição retirados: leia o PDF certo ou clique em <b>Salvar</b>.';
          pintarPdf();
        };
      };
      el.querySelector('#boxAnalise').addEventListener('change', pintarPdf);
      pintarPdf();
      el.querySelector('#arqLaudo').onchange = async e => {
        const f = e.target.files[0]; e.target.value = '';
        if (!f) return;
        const st = el.querySelector('#stLaudo');
        st.textContent = 'Lendo o PDF…';
        const r2 = await lerLaudoOuAvisar(f, aviso);
        if (!r2) { st.textContent = ''; return; }
        // "CORRIDA 34 - 227" × código do retorno "34-227-…"
        const cod = el.querySelector('#rCod');
        const pref = r2.corrida ? `${r2.corrida.refratario}-${r2.corrida.anual}` : '';
        if (pref && cod.value.trim() && !cod.value.trim().startsWith(pref + '-') && cod.value.trim() !== pref
          && !confirm(`O PDF é da corrida ${pref}, mas este retorno é o ${cod.value.trim()}.\n\nUsar a análise deste PDF mesmo assim?`)) { st.textContent = ''; return; }
        if (pref && !cod.value.trim() && !cod.readOnly) {
          cod.value = codigoRetornoDaCorrida(r2.corrida);   // só refratário-anual
        }
        el.querySelector('#boxAnalise').innerHTML = tabelaLab(r2);   // nada do arquivo anterior fica
        el.querySelector('#rRel').value = r2.relatorio || '';   // nunca fica o nº de outro laudo
        pdfNovo = f;
        laudo = { chave: 'laudo_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), nome: f.name || 'laudo.pdf', tamanho: f.size, em: new Date().toISOString() };
        pintarPdf();
        st.innerHTML = `<span class="txt-az">Lido: ${esc(f.name)}${r2.relatorio ? ' — relatório ' + esc(r2.relatorio) : ''}.</span>${r2.relatorio ? '' : ' <span class="txt-amar">Não achei o nº do relatório no PDF: digite no campo.</span>'} Confira e clique em <b>Salvar</b>.`;
      };
    },
  });
}
