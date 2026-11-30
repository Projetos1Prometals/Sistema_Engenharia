// =====================================================================
//  modelos_clientes/ficha_modelo/ficha_modelo.js — ficha do modelo de cliente
//  (dados, fotos e histórico). ?id=<id do modelo>
// =====================================================================
import { definirTrilha, esc, fmtData, icone, parametro, janela, aviso } from '../../comum/casca.js?v=2.0.6';
import { S, ED, url, iniciarTela, mostrar, bt, rotuloCli, tagSit, eventosDoModelo, fato, htmlFotosPorTipo, htmlFotosSaida, linhaDoTempo, registrarAcoes } from '../base_mcli.js?v=2.0.6';
import { faseDaFoto } from '../fotos.js?v=2.0.6';
import { sessaoInstrucao, temSessaoGuardada } from '../instrucao.js?v=2.0.6';
import { puxarFotosDoModelo, janelaLoginInstrucao } from '../sincronizar_ip.js?v=2.0.6';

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
      <div class="cartao"><h2><span class="cresce">${icone('camera')} Fotos de entrada (${nFase('entrada')})</span>
        ${ED && (m.ip || m.codProduto) ? bt(icone('baixar') + ' Puxar da Instrução de Processo', 'fotos-ip', 'so-ed', `data-id="${esc(id)}"`) : ''}</h2><div class="corpo">
        <p class="mut peq" style="margin-top:0">Como o modelo chegou: fotos da Instrução de Processo (caixa frente, caixa traseira e macho) ou tiradas na chegada.</p>${htmlFotosPorTipo(m, ED, 'entrada')}</div></div>
      <div class="cartao"><h2>${icone('camera')} Fotos de saída (${nFase('saida')})</h2><div class="corpo">
        <p class="mut peq" style="margin-top:0">Fotos que o comercial tira quando o modelo vai ser devolvido.</p>${htmlFotosSaida(m, ED)}</div></div>
      <div class="cartao"><h2>Histórico</h2><div class="corpo">${evs.length ? linhaDoTempo(evs, false) : '<p class="vazio">Sem registros ainda.</p>'}</div></div>`;
  };
  mostrar('mcli-modelos', ['Modelos'], desenhar);
}

// ---------- Fotos de entrada da Instrução de Processo (pedido do usuário: automático) ----------
// Ao abrir a ficha, com o login da Instrução guardado neste navegador, as fotos de entrada que faltam
// são puxadas sozinhas (uma vez por abertura). O botão faz o mesmo e pede o login se ainda não houver.
registrarAcoes({ 'fotos-ip': t => puxarFotos(t.dataset.id, false) });

async function puxarFotos(mid, automatico) {
  const supa = await sessaoInstrucao();
  if (!supa) { if (!automatico) janelaLoginInstrucao(s => rodar(s, mid, false)); return; }
  return rodar(supa, mid, automatico);
}
async function rodar(supa, mid, automatico) {
  try {
    if (!automatico) aviso('Lendo a Instrução de Processo…');
    const { ip, novas } = await puxarFotosDoModelo(supa, mid);
    if (novas.length) aviso(`${novas.length} foto(s) da IP ${ip.n} adicionada(s) na entrada.`);
    else if (!automatico) aviso(`Nada a puxar: a IP ${ip.n} não tem as fotos que faltam aqui.`);
  } catch (e) {
    console.warn(e);
    if (!automatico) aviso('Não foi possível puxar as fotos: ' + (e.message || e), 'erro');
  }
}
let jaTentou = false;
function tentarAuto(m) {
  if (jaTentou || !ED || !m || !(m.ip || m.codProduto) || !temSessaoGuardada()) return;
  const tem = new Set((m.fotos || []).filter(f => faseDaFoto(f) === 'entrada').map(f => f.tipo));
  if (tem.has('frente') && tem.has('traseira')) return;
  jaTentou = true;
  puxarFotos(m.id, true);
}
