// =====================================================================
//  calculo_liga/consumo/consumo.js — tela Consumo de materiais
//  Quanto se usou de retorno, sucata e ferroligas nas corridas, somado por
//  mês ou ano (a semana saiu a pedido do usuário, 2026-12-09), com gráfico.
//  Mesmas colunas da planilha de controle.
//  Conta só o que entra no forno: retorno = Solicitado (a recarga não entra).
// =====================================================================
import { esc, fmtKg, fmtData, icone, aviso, filtroDaTela } from '../../comum/casca.js?v=2.1.33';
import { mesmaLiga, numeroCorrida, corridaPrevista } from '../calculo.js?v=2.1.33';
import { S, C, optLigas, url, iniciarTela, aoMudarDados, ligaDe } from '../base_liga.js?v=2.1.33';

const anoAtual = String(new Date().getFullYear());
const f = filtroDaTela('consumo', { por: 'mes', ano: anoAtual, liga: '', planilha: true });
if (f.por !== 'ano') f.por = 'mes';   // filtro lembrado da versão com semana
iniciarTela({ tela: 'corridas', menu: 'consumo', trilha: ['Cálculo de Liga', 'Consumo de materiais'], desenhar });

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dd = n => String(n).padStart(2, '0');

// ---------- períodos ----------
// "2026-12-03" → Date em UTC (sem horário de verão atrapalhar a conta dos dias)
function dataUTC(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
}
function periodo(d, por) {
  if (por === 'mes') return { chave: `${d.getUTCFullYear()}-${dd(d.getUTCMonth() + 1)}`, rotulo: `${MESES[d.getUTCMonth()]}/${d.getUTCFullYear()}`, sub: '' };
  return { chave: String(d.getUTCFullYear()), rotulo: String(d.getUTCFullYear()), sub: '' };
}

// ---------- consumo de uma corrida (só o que entra no forno) ----------
// Sucata manual da ficha (corrida.manuais com tipo 'sucata'): soma como mais uma sucata, numa coluna própria
const SUC_MANUAL = { id: '~sucata-manual', nome: 'Sucata manual', tipo: 'sucata', mp: '' };
function consumoDe(c) {
  const kg = {};
  let retorno = 0, manual = 0;
  for (const r of c.retornos || []) retorno += +r.kg || 0;
  for (const m of c.manuais || []) {
    if (m.tipo !== 'sucata') manual += +m.kg || 0;
    else if (+m.kg) kg[SUC_MANUAL.id] = (kg[SUC_MANUAL.id] || 0) + +m.kg;
  }
  for (const [id, v] of Object.entries(c.materiais || {})) if (+v) kg[id] = (kg[id] || 0) + +v;
  return { kg, retorno, manual };
}
function somar(alvo, x) {
  alvo.corridas += 1; alvo.retorno += x.retorno; alvo.manual += x.manual;
  for (const [id, v] of Object.entries(x.kg)) alvo.kg[id] = (alvo.kg[id] || 0) + v;
}
const vazio = () => ({ corridas: 0, retorno: 0, manual: 0, kg: {} });

function desenhar() {
  C.innerHTML = `
    <div class="cab">
      <div class="cresce"><h1 class="titulo">Consumo de materiais</h1><p class="sub">Quanto foi usado de retorno, sucata e ferroligas nas corridas, por mês ou ano. Conta o que entrou no forno (a recarga do retorno não entra).</p></div>
      <button class="btn nao-imprimir" id="btCopiar" title="Copia a tabela para colar no Excel">${icone('documento')} Copiar para o Excel</button>
      <button class="btn nao-imprimir" id="btImprimir">${icone('impressora')} Imprimir</button>
    </div>
    <div class="cartao livre"><div class="corpo" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <div class="fichas" id="chips"></div>
      <select class="ent" id="fAno" style="width:auto"></select>
      <select class="ent" id="fLiga" style="width:auto;min-width:150px">${optLigas(f.liga, 'Todas as ligas')}</select>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px" title="Corridas antigas, trazidas das planilhas (Banco de dados e Controle Corrida)"><input type="checkbox" id="fPlan" ${f.planilha ? 'checked' : ''}> Incluir corridas importadas da planilha</label>
    </div></div>
    <div class="kpis" id="kpis"></div>
    <div class="cartao"><h2 id="tituloGraf">Consumo por mês (kg)</h2><div class="corpo"><div id="legenda" class="graf-legenda"></div><div id="grafico" class="graf-consumo"></div></div></div>
    <div class="rankings" id="rankings"></div>
    <div class="cartao"><div class="tab-wrap" id="tabela"></div></div>
    <p class="mut" id="rodape" style="font-size:12.5px"></p>`;
  const aberto = new Set();   // períodos com as corridas abertas embaixo
  C.querySelector('#chips').onclick = e => { const b = e.target.closest('[data-por]'); if (b) { f.por = b.dataset.por; aberto.clear(); atualizar(); } };
  C.querySelector('#fAno').onchange = e => { f.ano = e.target.value; aberto.clear(); atualizar(); };
  C.querySelector('#fLiga').onchange = e => { f.liga = e.target.value; atualizar(); };
  C.querySelector('#fPlan').onchange = e => { f.planilha = e.target.checked; atualizar(); };
  C.querySelector('#btImprimir').onclick = () => window.print();
  C.querySelector('#tabela').onclick = e => {
    if (e.target.closest('a')) return;
    const tr = e.target.closest('tr[data-per]');
    if (!tr) return;
    const k = tr.dataset.per;
    if (aberto.has(k)) aberto.delete(k); else aberto.add(k);
    atualizar();
  };
  let copiar = '';
  C.querySelector('#btCopiar').onclick = async () => {
    try { await navigator.clipboard.writeText(copiar); aviso('Tabela copiada: cole no Excel (Ctrl+V).'); }
    catch (e) { aviso('Não consegui copiar: ' + e.message, 'erro'); }
  };

  function atualizar() {
    // corridas que entram (liga, planilha) com data
    const base = S.corridas.filter(c => !corridaPrevista(c) && (f.planilha || c.origem !== 'planilha') && (!f.liga || mesmaLiga(S.ligas, c.liga, f.liga)));
    const semData = base.filter(c => !dataUTC(c.data)).length;
    const anos = [...new Set(base.map(c => String(c.data || '').slice(0, 4)).filter(a => /^\d{4}$/.test(a)))].sort().reverse();
    if (!anos.includes(anoAtual)) anos.unshift(anoAtual);

    C.querySelector('#chips').innerHTML = [['mes', 'Mês'], ['ano', 'Ano']]
      .map(([k, t]) => `<button class="ficha ${f.por === k ? 'sel' : ''}" data-por="${k}">Por ${t.toLowerCase()}</button>`).join('');
    const selAno = C.querySelector('#fAno');
    selAno.innerHTML = `<option value="">Todos os anos</option>` + anos.map(a => `<option ${a === f.ano ? 'selected' : ''}>${a}</option>`).join('');
    if (f.ano && !anos.includes(f.ano)) f.ano = '';
    selAno.value = f.ano;

    // agrupa por período
    const grupos = new Map();
    const total = vazio();
    const porLiga = new Map();   // liga fundida → { corridas, kg de carga }
    for (const c of base) {
      const d = dataUTC(c.data);
      if (!d || (f.ano && String(d.getUTCFullYear()) !== f.ano)) continue;
      const p = periodo(d, f.por);
      if (!grupos.has(p.chave)) grupos.set(p.chave, { ...p, soma: vazio(), corridas: [] });
      const g = grupos.get(p.chave), x = consumoDe(c);
      somar(g.soma, x); somar(total, x);
      g.corridas.push({ c, x });
      const nomeLiga = (ligaDe(c.liga) || {}).nome || c.liga || '(sem liga)', l = porLiga.get(nomeLiga) || { corridas: 0, kg: 0 };
      l.corridas++; l.kg += x.retorno + x.manual + Object.values(x.kg).reduce((a, b) => a + b, 0);
      porLiga.set(nomeLiga, l);
    }
    const lista = [...grupos.values()].sort((a, b) => b.chave.localeCompare(a.chave));

    // colunas: só os materiais usados no que está na tela (sucatas, depois ferroligas, na ordem do cadastro)
    const usados = new Set(Object.keys(total.kg));
    const cad = [...S.materiais, SUC_MANUAL].filter(m => usados.has(m.id));
    const semCad = [...usados].filter(id => id !== SUC_MANUAL.id && !S.materiais.some(m => m.id === id)).map(id => ({ id, nome: id, tipo: 'liga', mp: '' }));
    const suc = cad.filter(m => m.tipo === 'sucata');
    const lig = [...cad.filter(m => m.tipo !== 'sucata'), ...semCad];
    const temManual = total.manual > 0;
    const cargaDe = s => s.retorno + s.manual + Object.values(s.kg).reduce((a, b) => a + b, 0);
    const somaDe = (s, mats) => mats.reduce((a, m) => a + (s.kg[m.id] || 0), 0);

    // KPIs do que está filtrado
    const nomePer = n => ({ mes: ['mês', 'meses'], ano: ['ano', 'anos'] })[f.por][n === 1 ? 0 : 1];
    C.querySelector('#kpis').innerHTML =
      `<div class="kpi"><b>${total.corridas}</b><span>Corridas${lista.length ? ` em ${lista.length} ${nomePer(lista.length)}` : ''}</span></div>` +
      `<div class="kpi verde"><b>${fmtKg(total.retorno) || '0'}</b><span>Kg de retorno</span></div>` +
      `<div class="kpi roxo"><b>${fmtKg(somaDe(total, suc)) || '0'}</b><span>Kg de sucata</span></div>` +
      `<div class="kpi lar"><b>${fmtKg(somaDe(total, lig)) || '0'}</b><span>Kg de ferroligas</span></div>` +
      `<div class="kpi amar"><b>${fmtKg(cargaDe(total)) || '0'}</b><span>Kg de carga no forno</span></div>`;

    const v = n => (n ? fmtKg(n) : '<span class="zero">–</span>');
    const celulas = s => `<td class="dir num">${s.corridas}</td><td class="dir num sep">${v(s.retorno)}</td>`
      + suc.map((m, i) => `<td class="dir num ${i ? '' : 'sep'}">${v(s.kg[m.id])}</td>`).join('')
      + lig.map((m, i) => `<td class="dir num ${i ? '' : 'sep'}">${v(s.kg[m.id])}</td>`).join('')
      + (temManual ? `<td class="dir num sep">${v(s.manual)}</td>` : '')
      + `<td class="dir num sep"><b>${v(cargaDe(s))}</b></td>`;
    const th = m => `<th class="mat" title="${esc(m.mp || '')}">${esc(m.nome)}${m.mp ? `<small>${esc(m.mp)}</small>` : ''}</th>`;
    const rotPer = { mes: 'Mês', ano: 'Ano' }[f.por];

    C.querySelector('#tabela').innerHTML = !lista.length
      ? `<div class="vazio">Nenhuma corrida ${f.ano ? 'em ' + esc(f.ano) : ''}${f.liga ? ' da liga ' + esc(f.liga) : ''}.</div>`
      : `<table class="tab tab-consumo"><thead>
          <tr><th rowspan="2">${rotPer}</th><th rowspan="2" class="dir">Corridas</th><th rowspan="2" class="mat sep">Retorno</th>
            ${suc.length ? `<th colspan="${suc.length}" class="grupo suc sep">Sucata (kg)</th>` : ''}
            ${lig.length ? `<th colspan="${lig.length}" class="grupo lig sep">Ferroligas (kg)</th>` : ''}
            ${temManual ? '<th rowspan="2" class="mat sep">Retorno manual</th>' : ''}
            <th rowspan="2" class="mat sep">Carga total</th></tr>
          <tr>${suc.map(th).join('')}${lig.map(th).join('')}</tr>
        </thead><tbody>
        ${lista.map(g => `<tr class="clic" data-per="${esc(g.chave)}" title="Clique para ver as corridas">
            <td><b>${esc(g.rotulo)}</b>${g.sub ? ` <span class="mut" style="font-size:12px">${esc(g.sub)}</span>` : ''}</td>${celulas(g.soma)}</tr>
          ${aberto.has(g.chave) ? g.corridas.sort((a, b) => String(a.c.data).localeCompare(String(b.c.data)) || (+a.c.anual || 0) - (+b.c.anual || 0)).map(({ c, x }) => `<tr class="detalhe">
            <td>&nbsp;&nbsp;<a href="${url('ficha_corrida', { id: c.id })}">${esc(numeroCorrida(c))}</a> <span class="mut">${fmtData(c.data)} · ${esc(c.liga || '')}</span></td>
            ${celulas({ ...x, corridas: 1 })}</tr>`).join('') : ''}`).join('')}
        </tbody>
        <tfoot><tr><td>Total</td>${celulas(total)}</tr></tfoot></table>`;
    C.querySelector('#rodape').textContent = (semData ? `${semData} corrida(s) sem data não entram na conta. ` : '')
      + 'Clique numa linha (ou numa coluna do gráfico) para ver as corridas daquele período.';
    desenharGrafico(lista, { suc, lig, temManual, somaDe });
    desenharRankings(total, porLiga, suc, lig);

    // texto para o Excel (separado por tabulação, números com vírgula)
    const n = x => (x ? String(Math.round(x * 10) / 10).replace('.', ',') : '0');
    const cab = [rotPer, 'Corridas', 'Retorno', ...suc.map(m => m.nome), ...lig.map(m => m.nome), ...(temManual ? ['Retorno manual'] : []), 'Carga total'];
    const linha = (rot, s) => [rot, s.corridas, n(s.retorno), ...suc.map(m => n(s.kg[m.id])), ...lig.map(m => n(s.kg[m.id])), ...(temManual ? [n(s.manual)] : []), n(cargaDe(s))].join('\t');
    copiar = [cab.join('\t'), ...lista.map(g => linha(g.rotulo + (g.sub ? ' (' + g.sub + ')' : ''), g.soma)), linha('Total', total)].join('\n');
  }
  // ---------- rankings: sucatas, ferroligas e ligas mais usadas (barras deitadas, maior em cima) ----------
  function desenharRankings(total, porLiga, suc, lig) {
    const el = C.querySelector('#rankings');
    const periodoTxt = f.ano ? `em ${f.ano}` : 'em todos os anos';
    const MAX = 12;
    const cartao = (titulo, itens, cor, unidade, vazio) => {
      itens = itens.filter(i => i.v > 0).sort((a, b) => b.v - a.v);
      if (itens.length > MAX) {   // o resto vira "Outros"
        const resto = itens.slice(MAX - 1);
        itens = [...itens.slice(0, MAX - 1), { nome: `Outros (${resto.length})`, v: resto.reduce((s, i) => s + i.v, 0), dica: resto.map(i => i.nome).join(', '), outros: true }];
      }
      const soma = itens.reduce((s, i) => s + i.v, 0), max = Math.max(0, ...itens.filter(i => !i.outros).map(i => i.v));   // "Outros" não dita a escala
      return `<div class="cartao"><h2>${titulo} <span class="mut" style="text-transform:none;letter-spacing:0;font-weight:400">${periodoTxt}</span></h2><div class="corpo">
        ${!itens.length ? `<div class="vazio" style="padding:14px">${vazio}</div>` : itens.map((i, k) => {
          const pct = soma ? Math.round(i.v / soma * 100) : 0;
          return `<div class="rk-linha${k === 0 && !i.outros ? ' rk-1' : ''}" title="${esc(i.nome)}: ${fmtKg(i.v)} ${unidade} (${pct}%)${i.sub ? ' · ' + esc(i.sub) : ''}${i.dica ? '\n' + esc(i.dica) : ''}">
            <span class="rk-nome">${esc(i.nome)}</span>
            <span class="rk-trilho"><span class="rk-barra" style="width:${max ? Math.min(100, i.v / max * 100).toFixed(1) : 0}%;background:${i.outros ? 'var(--mut2)' : cor}"></span></span>
            <span class="rk-valor">${fmtKg(i.v)} <small>${unidade} · ${pct}%</small>${i.sub ? `<small class="rk-sub">${esc(i.sub)}</small>` : ''}</span>
          </div>`;
        }).join('')}</div></div>`;
    };
    const mat = mats => mats.map(m => ({ nome: m.nome, v: total.kg[m.id] || 0 }));
    el.innerHTML =
      cartao('Sucatas mais usadas', mat(suc), 'var(--g2)', 'kg', 'Nenhuma sucata usada.') +
      cartao('Ferroligas mais usadas', mat(lig), 'var(--g3)', 'kg', 'Nenhuma ferroliga usada.') +
      (f.liga ? '' : cartao('Ligas mais fundidas', [...porLiga].map(([nome, l]) => ({ nome, v: l.kg, sub: `${l.corridas} corrida${l.corridas === 1 ? '' : 's'}` })), 'var(--g5)', 'kg de carga', 'Nenhuma corrida.'));
  }

  // ---------- gráfico: colunas empilhadas por período (retorno, sucata, ferroligas, retorno manual) ----------
  let ultimoGraf = null;
  function desenharGrafico(lista, ctx) {
    ultimoGraf = [lista, ctx];
    const { suc, lig, temManual, somaDe } = ctx;
    const el = C.querySelector('#grafico'), leg = C.querySelector('#legenda');
    C.querySelector('#tituloGraf').textContent = f.por === 'mes' ? `Consumo por mês${f.ano ? ' — ' + f.ano : ''} (kg)` : 'Consumo por ano (kg)';
    // ordem fixa das séries (a cor segue o material, não a posição)
    const series = [
      { nome: 'Retorno', cor: 'var(--g1)', v: s => s.retorno },
      { nome: 'Sucata', cor: 'var(--g2)', v: s => somaDe(s, suc) },
      { nome: 'Ferroligas', cor: 'var(--g3)', v: s => somaDe(s, lig) },
      ...(temManual ? [{ nome: 'Retorno manual', cor: 'var(--g4)', v: s => s.manual }] : []),
    ];
    // períodos seguidos, da esquerda (mais antigo) para a direita; meses sem corrida aparecem vazios
    const porChave = new Map(lista.map(g => [g.chave, g]));
    const ks = lista.map(g => g.chave).sort();
    const chaves = [];
    if (f.por === 'mes') {
      if (f.ano) MESES.forEach((_, i) => chaves.push(`${f.ano}-${dd(i + 1)}`));
      else if (ks.length) {
        let [a, m] = ks[0].split('-').map(Number); const [a2, m2] = ks[ks.length - 1].split('-').map(Number);
        while (a < a2 || (a === a2 && m <= m2)) { chaves.push(`${a}-${dd(m)}`); if (++m > 12) { m = 1; a++; } }
      }
    } else if (ks.length) for (let a = +ks[0]; a <= +ks[ks.length - 1]; a++) chaves.push(String(a));
    const rotCurto = k => (f.por === 'ano' ? k : f.ano ? MESES[+k.slice(5) - 1] : `${MESES[+k.slice(5) - 1]}/${k.slice(2, 4)}`);
    const rotLongo = k => (f.por === 'ano' ? k : `${MESES[+k.slice(5) - 1]}/${k.slice(0, 4)}`);
    const barras = chaves.map(k => { const g = porChave.get(k), vals = series.map(s => (g ? s.v(g.soma) : 0)); return { k, g, vals, total: vals.reduce((a, b) => a + b, 0) }; });
    if (!barras.some(b => b.total)) { el.innerHTML = '<div class="vazio">Sem consumo nesse período.</div>'; leg.innerHTML = ''; return; }
    leg.innerHTML = series.map(s => `<span><i style="background:${s.cor}"></i>${s.nome}</span>`).join('');

    const W = Math.max(320, el.clientWidth || 900), H = 280, m = { l: 64, r: 10, t: 12, b: 30 };
    const max = Math.max(...barras.map(b => b.total));
    const bruto = max / 4, pot = 10 ** Math.floor(Math.log10(bruto));
    const passo = [1, 2, 2.5, 5, 10].map(x => x * pot).find(x => x >= bruto);
    const topo = Math.ceil(max / passo) * passo;
    const y = v => m.t + (H - m.t - m.b) * (1 - v / topo);
    const bw = (W - m.l - m.r) / barras.length, larg = Math.max(4, Math.min(56, bw * 0.62));
    const cadaN = Math.max(1, Math.ceil(barras.length / Math.max(1, Math.floor((W - m.l - m.r) / 44))));
    let svg = '';
    for (let v = 0; v <= topo + passo / 1e6; v += passo) {
      svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="${v ? 'g-grade' : 'g-base'}"/>`
        + `<text x="${m.l - 8}" y="${y(v) + 4}" class="g-eixo" text-anchor="end">${fmtKg(v) || '0'}</text>`;
    }
    barras.forEach((b, i) => {
      const cx = m.l + bw * i + bw / 2, x = cx - larg / 2;
      const segs = []; let acum = 0;
      b.vals.forEach((v, j) => { if (v > 0) { segs.push({ j, de: acum, ate: acum + v }); acum += v; } });
      segs.forEach((s, n) => {
        const yTopo = y(s.ate), yBase = y(s.de) - (n ? 2 : 0);   // 2 px de folga entre as partes
        const h = yBase - yTopo; if (h <= 0.3) return;
        if (n === segs.length - 1) {   // só a ponta de cima da coluna é arredondada
          const r = Math.min(4, h, larg / 2);
          svg += `<path d="M${x},${yBase}V${yTopo + r}Q${x},${yTopo} ${x + r},${yTopo}H${x + larg - r}Q${x + larg},${yTopo} ${x + larg},${yTopo + r}V${yBase}Z" fill="${series[s.j].cor}"/>`;
        } else svg += `<rect x="${x}" y="${yTopo}" width="${larg}" height="${h}" fill="${series[s.j].cor}"/>`;
      });
      if (i % cadaN === 0) svg += `<text x="${cx}" y="${H - 10}" class="g-eixo" text-anchor="middle">${esc(rotCurto(b.k))}</text>`;
      svg += `<rect class="g-alvo" data-i="${i}" x="${m.l + bw * i}" y="${m.t}" width="${bw}" height="${H - m.t - m.b}"/>`;   // área do mouse: a coluna inteira
    });
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Gráfico de consumo de materiais (a tabela abaixo tem os mesmos números)">${svg}</svg><div class="g-dica" hidden></div>`;
    const dica = el.querySelector('.g-dica');
    el.querySelectorAll('.g-alvo').forEach(a => {
      const b = barras[+a.dataset.i];
      a.addEventListener('mouseenter', () => {
        a.classList.add('ativo');
        dica.innerHTML = `<b>${esc(rotLongo(b.k))}</b>${b.g ? ` <span class="mut">· ${b.g.soma.corridas} corrida${b.g.soma.corridas === 1 ? '' : 's'}</span>` : ''}`
          + series.map((s, j) => `<div><i style="background:${s.cor}"></i>${s.nome}<span>${fmtKg(b.vals[j]) || '–'}</span></div>`).join('')
          + `<div class="tot">Carga total<span>${fmtKg(b.total) || '–'} kg</span></div>`;
        dica.hidden = false;
        const ax = +a.getAttribute('x') + bw / 2, dw = dica.offsetWidth;
        dica.style.left = Math.min(Math.max(0, ax - dw / 2), W - dw) + 'px';
        dica.style.top = '0px';
      });
      a.addEventListener('mouseleave', () => { a.classList.remove('ativo'); dica.hidden = true; });
      a.addEventListener('click', () => {
        if (!b.g) return;
        aberto.add(b.k); atualizar();
        const tr = C.querySelector(`tr[data-per="${CSS.escape(b.k)}"]`); if (tr) tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  }
  if (!window._consumoResize) {
    window._consumoResize = true;
    let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => ultimoGraf && desenharGrafico(...ultimoGraf), 150); });
  }

  aoMudarDados(atualizar);
  atualizar();
}
