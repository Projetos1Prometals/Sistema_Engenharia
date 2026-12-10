// =====================================================================
//  modelos_clientes/ficha_modelo/ficha_modelo.js — ficha do modelo de cliente
//  (dados, fotos e histórico). ?id=<id do modelo>
// =====================================================================
import { definirTrilha, esc, fmtData, icone, parametro, janela, aviso } from '../../comum/casca.js?v=2.1.15';
import { S, ED, url, iniciarTela, mostrar, bt, rotuloCli, tagSit, eventosDoModelo, fato, htmlFotosPorTipo, htmlFotosSaida, linhaDoTempo, registrarAcoes } from '../base_mcli.js?v=2.1.15';
import { faseDaFoto } from '../fotos.js?v=2.1.15';
import { sessaoInstrucao, temSessaoGuardada } from '../instrucao.js?v=2.1.15';
import { puxarDoModelo, janelaLoginInstrucao, faltasNaIP } from '../sincronizar_ip.js?v=2.1.15';
import { fmtDataHora } from '../folha_devolucao.js?v=2.1.15';

iniciarTela({ menu: 'mcli-modelos', desenhar: () => paginaModelo(parametro('id')) });

function paginaModelo(id) {
  const desenhar = () => {
    const m = S.modelos.get(id);
    if (!m) return `<div class="faixa verm">Este modelo não existe (pode ter sido excluído).</div><a class="btn" href="${url('modelos')}">${icone('voltar')} Modelos</a>`;
    definirTrilha(['Modelos de clientes', 'Modelos', m.codigo || '']);
    const podeDevolver = m.status === 'na_empresa' || m.status === 'em_conserto';
    const dev = m.status === 'separado' && m.devolucaoId ? S.devolucoes.get(m.devolucaoId) : null;
    const evs = eventosDoModelo(id);
    const nFase = fase => (m.fotos || []).filter(f => faseDaFoto(f) === fase).length;
    setTimeout(() => tentarAuto(S.modelos.get(id)), 0);   // fotos de entrada da Instrução, sozinho
    return `
      <div class="cab"><div class="cresce"><div class="mc-cod">${esc(m.codigo)}${m.codProduto ? ` · produto <b>${esc(m.codProduto)}</b>` : ''}</div>
        <h1 class="titulo">${esc(m.descricao)}</h1><p class="sub">${esc(rotuloCli(m.clienteId))} · ${tagSit(m.status)}</p></div>
        <a class="btn" href="${url('modelos')}">${icone('voltar')} Modelos</a>
        ${m.codProduto ? `<a class="btn" href="${url('produto', { codigo: m.codProduto })}">${icone('olho')} Página do produto</a>` : ''}</div>
      ${ED || dev ? `<div class="mc-acoes">
        ${bt('+ Conserto', 'ev-novo', '', `data-tipo="conserto" data-id="${esc(id)}"`)}
        ${bt('+ Ocorrência', 'ev-novo', '', `data-tipo="ocorrencia" data-id="${esc(id)}"`)}
        ${bt('+ Nova chegada', 'ev-novo', '', `data-tipo="entrada" data-id="${esc(id)}"`)}
        ${bt('Local / situação', 'mover', '', `data-id="${esc(id)}"`)}
        ${podeDevolver ? bt(icone('caminhao') + ' Devolver ao cliente', 'devolver', 'pri', `data-id="${esc(id)}"`) : ''}
        ${dev ? `<a class="btn pri" href="${url('devolucao', { id: dev.id })}">Ver documento ${esc(dev.numero)}</a>` : ''}
        <span class="cresce"></span>
        ${bt('Editar', 'editar-modelo', '', `data-id="${esc(id)}"`)}
        ${bt(icone('lixo') + ' Excluir', 'excluir-modelo', 'perigo', `data-id="${esc(id)}"`)}</div>` : ''}
      <div class="cartao"><div class="corpo"><dl class="mc-fatos">
        ${fato('Código do produto', esc(m.codProduto))}${m.ip ? fato('Instrução de Processo', 'IP ' + esc(m.ip)) : ''}${fato('Modelo / referência', esc(m.referencia))}
        ${fato('Total de partes', esc(m.partes ?? ''))}${fato('Material do modelo', esc(m.material))}
        ${fato('Liga da peça', esc(m.liga))}${fato('Localização', esc(m.localizacao))}
        ${fato('NF de entrada', esc(m.nfEntrada))}${fato('Chegada', fmtData(m.dataEntrada))}
        ${fato('Última movimentação', fmtData(m.ultimaMov))}
        ${m.obs ? `<div style="grid-column:1/-1"><dt>Observações</dt><dd style="white-space:pre-wrap">${esc(m.obs)}</dd></div>` : ''}
      </dl></div></div>
      <div class="cartao"><h2><span class="cresce">Instrução de Processo</span>
        ${ED && (m.ip || m.codProduto) ? bt(icone('baixar') + ' Puxar da Instrução de Processo', 'fotos-ip', 'so-ed', `data-id="${esc(id)}"`) : ''}</h2>
        <div class="corpo">${htmlInstrucao(m)}</div></div>
      <div class="cartao"><h2>${icone('camera')} Fotos de entrada (${nFase('entrada')})</h2><div class="corpo">
        <p class="mut peq" style="margin-top:0">Como o modelo chegou: fotos da Instrução de Processo (caixa frente, caixa traseira e macho, marcadas “IP”) ou tiradas na chegada.</p>${htmlFotosPorTipo(m, ED, 'entrada')}</div></div>
      <div class="cartao"><h2>${icone('camera')} Fotos de saída (${nFase('saida')})</h2><div class="corpo">
        <p class="mut peq" style="margin-top:0">Fotos que o comercial tira quando o modelo vai ser devolvido.</p>${htmlFotosSaida(m, ED)}</div></div>
      <div class="cartao"><h2>Histórico</h2><div class="corpo">${evs.length ? linhaDoTempo(evs, false) : '<p class="vazio">Sem registros ainda.</p>'}</div></div>`;
  };
  mostrar('mcli-modelos', ['Modelos'], desenhar);
}

// ---------- Instrução de Processo (pedido do usuário: automático) ----------
// Ao abrir a ficha, com o login da Instrução guardado neste navegador, o modelo é atualizado sozinho
// (Dados da Peça, fotos de entrada que faltam, revisões no histórico) uma vez por abertura, se ainda não
// foi lido da IP ou se faltam as fotos de frente/traseira. O botão faz o mesmo e pede o login se não houver.
registrarAcoes({ 'fotos-ip': t => puxar(t.dataset.id, false) });

// Quadro com o que veio da IP (modelo.instrucao) e o que a IP não tem
function htmlInstrucao(m) {
  const r = m.instrucao;
  if (!r) return m.ip ? `<p class="mut" style="margin:0">Vinculado à IP ${esc(m.ip)}, ainda não lida por inteiro. Use “Puxar da Instrução de Processo”.</p>`
    : `<p class="mut" style="margin:0">${m.codProduto ? 'Nenhuma IP lida para este código do produto ainda.' : 'Sem código do produto: não há como achar a IP deste modelo.'}</p>`;
  const tem = new Set(r.fotos || []);
  const foto = (slot, nome) => (tem.has(slot) ? `${nome} ✓` : slot === 'macho' && !r.temMacho ? `${nome}: peça sem macho` : `${nome}: <span style="color:var(--verm)">não tem</span>`);
  const faltas = faltasNaIP(r);
  return `<dl class="mc-fatos">
      ${fato('IP', 'IP ' + esc(r.n))}${fato('Data', esc(r.data))}${fato('Cliente na IP', esc(r.cliente))}
      ${fato('Código', esc(r.codigo))}${fato('Descrição na IP', esc(r.descricao))}${fato('Liga', esc(r.liga))}
      ${fato('Aprovação', esc(r.aprovacao))}${fato('Destino do molde', esc(r.destino))}${fato('Revisão atual', r.revisao ? String(r.revisao).padStart(2, '0') : '00')}
      ${fato('Fotos na IP', [foto('caixa_frente', 'Caixa Frente'), foto('caixa_traseira', 'Caixa Traseira'), foto('macho', 'Macho')].join(' · '))}
    </dl>
    ${faltas.length ? `<ul class="mc-ip-faltas mut peq">${faltas.map(x => `<li>Indisponível: ${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="mut peq" style="margin:8px 0 0">Lido da Instrução de Processo em ${fmtDataHora(r.lidoEm)}. Os campos do modelo só são preenchidos pela IP quando estão em branco aqui; as revisões ficam no histórico.</p>`;
}

async function puxar(mid, automatico) {
  const supa = await sessaoInstrucao();
  if (!supa) { if (!automatico) janelaLoginInstrucao(s => rodar(s, mid, false)); return; }
  return rodar(supa, mid, automatico);
}
async function rodar(supa, mid, automatico) {
  try {
    if (!automatico) aviso('Lendo a Instrução de Processo…');
    const { ip, res } = await puxarDoModelo(supa, mid);
    const partes = [];
    if (res.fotos) partes.push(`${res.fotos} foto(s) de entrada`);
    if (res.revisoes) partes.push(`${res.revisoes} revisão(ões) no histórico`);
    if (res.completados && !res.fotos) partes.push('dados completados');
    const faltas = faltasNaIP((S.modelos.get(mid) || {}).instrucao);
    if (partes.length) aviso(`IP ${ip.n}: ${partes.join(', ')}.` + (faltas.length ? ` Indisponível: ${faltas.join('; ')}.` : ''));
    else if (!automatico) aviso(`IP ${ip.n}: tudo em dia.` + (faltas.length ? ` Indisponível na IP: ${faltas.join('; ')}.` : ''));
    if (res.indisponiveis.length) aviso(res.indisponiveis.join('; ') + '.', 'erro');
    if (res.falhas) aviso(`${res.falhas} foto(s) da IP ${ip.n} não puderam ser trazidas (veja o console, F12).`, 'erro');
  } catch (e) {
    console.warn(e);
    if (!automatico) aviso('Sem correspondência na Instrução de Processo: ' + (e.message || e), 'erro');
  }
}
let jaTentou = false;
function tentarAuto(m) {
  if (jaTentou || !ED || !m || !(m.ip || m.codProduto) || !temSessaoGuardada()) return;
  const tem = new Set((m.fotos || []).filter(f => faseDaFoto(f) === 'entrada').map(f => f.tipo));
  if (m.instrucao && tem.has('frente') && tem.has('traseira')) return;
  jaTentou = true;
  puxar(m.id, true);
}
