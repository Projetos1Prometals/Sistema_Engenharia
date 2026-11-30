// =====================================================================
//  modelos_clientes/ficha_modelo/ficha_modelo.js — ficha do modelo de cliente
//  (dados, fotos e histórico). ?id=<id do modelo>
// =====================================================================
import { definirTrilha, esc, fmtData, icone, parametro, janela, aviso } from '../../comum/casca.js?v=2.0.5';
import { S, ED, url, iniciarTela, mostrar, bt, rotuloCli, tagSit, eventosDoModelo, fato, htmlFotosPorTipo, htmlFotosSaida, linhaDoTempo, registrarAcoes, gravarModelo } from '../base_mcli.js?v=2.0.5';
import { faseDaFoto, enviarFotos } from '../fotos.js?v=2.0.5';
import { entrarInstrucao, lerIPs, fotoDaIP, FOTOS_IP } from '../instrucao.js?v=2.0.5';
import { norm } from '../planilha.js?v=2.0.5';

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

// ---------- Puxar as fotos de entrada da Instrução de Processo (pedido do usuário) ----------
// Acha a IP pelo nº guardado no modelo ou, sem ele, pelo código do produto (a de cliente; senão a mais nova)
// e traz caixa frente / caixa traseira / macho que ainda faltam nas fotos de entrada. Só lê a Instrução.
registrarAcoes({ 'fotos-ip': t => janelaFotosIP(t.dataset.id) });

function janelaFotosIP(mid) {
  janela({
    titulo: 'Fotos da Instrução de Processo',
    html: `<p class="mut" style="margin-top:0">Use o login da Instrução de Processo. Ele só serve para ler as fotos agora: não fica guardado.
      Só entram as fotos que ainda faltam na entrada (caixa frente, caixa traseira e macho).</p>
      <div class="mc-form">
        <label class="campo l2">E-mail<input class="ent" id="ipEmail" type="email" autocomplete="off"></label>
        <label class="campo l2">Senha<input class="ent" id="ipSenha" type="password" autocomplete="off"></label>
      </div>`,
    botoes: [
      { texto: 'Cancelar' },
      { texto: 'Puxar fotos', cls: 'pri', acao: async el => {
        const email = el.querySelector('#ipEmail').value.trim(), senha = el.querySelector('#ipSenha').value;
        if (!email || !senha) { aviso('Preencha o e-mail e a senha da Instrução de Processo.', 'erro'); return false; }
        const botoes = el.querySelectorAll('footer button');
        botoes.forEach(b => { b.disabled = true; });
        try {
          await puxarFotosIP(mid, email, senha);
        } catch (e) {
          console.error(e);
          aviso('Não foi possível ler a Instrução de Processo: ' + (e.message || e), 'erro');
          botoes.forEach(b => { b.disabled = false; });
          return false;
        }
      } },
    ],
  });
}

async function puxarFotosIP(mid, email, senha) {
  aviso('Lendo a Instrução de Processo…');
  const supa = await entrarInstrucao(email, senha);
  try {
    const m = S.modelos.get(mid);
    const ips = await lerIPs(supa);
    let ip = m.ip ? ips.find(x => x.n === Number(m.ip)) : null;
    if (!ip && m.codProduto) {
      const mesmas = ips.filter(x => x.codigo && norm(x.codigo) === norm(m.codProduto));   // em ordem de nº
      ip = mesmas.filter(x => x.deCliente).pop() || mesmas.pop() || null;
    }
    if (!ip) throw new Error(`nenhuma IP ${m.ip ? 'nº ' + m.ip : 'com o código do produto ' + m.codProduto}`);
    const jaTem = new Set((m.fotos || []).filter(f => faseDaFoto(f) === 'entrada').map(f => f.tipo));
    const novas = [];
    for (const [slot, tipo] of Object.entries(FOTOS_IP)) {
      if (jaTem.has(tipo)) continue;
      aviso(`Puxando foto da IP ${ip.n}…`);
      const blob = await fotoDaIP(supa, ip.n, slot);
      if (!blob) continue;
      const [fid] = await enviarFotos([blob]);
      novas.push({ id: fid, tipo });
    }
    const atual = S.modelos.get(mid) || m;
    const mud = {};
    if (novas.length) mud.fotos = [...(atual.fotos || []), ...novas];
    if (!atual.ip) mud.ip = ip.n;
    if (Object.keys(mud).length) gravarModelo(mid, mud);
    aviso(novas.length ? `${novas.length} foto(s) da IP ${ip.n} adicionada(s) na entrada.`
      : jaTem.size ? `Nada a puxar: a entrada já tem as fotos (ou a IP ${ip.n} não tem as que faltam).` : `A IP ${ip.n} não tem fotos da caixa nem do macho.`);
  } finally {
    supa.auth.signOut().catch(() => {});
  }
}
