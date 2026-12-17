# Sistema Engenharia — Prometals

Site estático (HTML + JS em módulos, sem build) publicado no GitHub Pages; dados no Firebase
(Firestore) ou, sem `config.js` preenchido, em modo local (localStorage). Textos da tela e do código
em português. Visão geral e passo a passo de instalação: `LEIA-ME.md`.

## Estrutura (pedido do usuário, 2026-11-27): uma pasta por módulo, uma pasta por tela, nomes em snake_case
- Módulo = pasta (as seções do menu): `demandas_engenharia/`, `calculo_liga/`, `almoxarifado_modelos/`, `modelos_prometals/`, `modelos_clientes/`,
  `certificados/`, `sistema/`. Partes de todos: `comum/` (`casca.js`, `banco.js`, `tema.css`, `inicio.js`). Raiz: `index.html`
  (login + Visão geral), `404.html`, `config.js`.
- **Cada tela é uma página própria**: `<módulo>/<tela>/` com `index.html`, `<tela>.css` e `<tela>.js` (ex.:
  `calculo_liga/corridas/corridas.js`). Ficha/registro abre por parâmetro: `ficha_corrida/index.html?id=…`,
  `certificado/?id=…`, `ficha_modelo/?id=…` (novo: sem id; `?pos=K25`), `devolucao/?id=…`, `produto/?codigo=…`,
  `certificados/lista/?novo=<id da corrida>` (abre "Novo certificado").
- Na pasta do módulo: `base_<módulo>.js` (carrega os dados, confere o acesso — `iniciarTela({…, desenhar})` — e os ajudantes
  comuns; a tela registra em `aoMudarDados(fn)` o que refazer quando o banco muda), `<módulo>.css` (estilos comuns às telas)
  e os arquivos sem tela (`calculo.js`, `regras.js`, `folha_certificado.js`…). Endereço de outra tela: `url('tela', {id})`
  da base, ou `endereco('modulo/tela', params)` de `casca.js`. Nomes de pastas e arquivos em snake_case; dentro do JS,
  camelCase (padrão do JavaScript).
- Trocar de página logo depois de gravar: use `ir(url)` de `casca.js` (espera a gravação, até 1,5 s); links clicados com
  gravação em andamento esperam sozinhos. Filtros das listas: `filtroDaTela()` (lembrados na aba, sessionStorage).
- `404.html`: o GitHub Pages mostra para endereço inexistente; leva os endereços antigos (`liga/index.html#/corridas`,
  `modelos-clientes/index.html#/produto/<código>`…) e a pasta do módulo sozinha para a tela nova.
- Tela nova: criar a pasta com os 3 arquivos (copiar o `index.html` de outra tela do módulo), item em `MENU` (`casca.js`)
  e, se tiver permissão própria, em `TELAS`.

## Versão (cache do navegador)
- **Um número só** para tudo: `VERSAO` em `comum/casca.js` = o `?v=` de **todos** os `import`, `<script>` e `<link>`
  (hoje 2.1.33). Ao mudar qualquer .js/.css, suba a versão em todos de uma vez
  (`sed -i -E "s/\?v=[0-9]+\.[0-9]+\.[0-9]+/?v=X.Y.Z/g"` nos .js/.html), para o navegador não misturar arquivos novos com
  antigos do cache (e `casca.js`/`banco.js` não virarem duas cópias, o que quebra o acesso carregado).

## API Prometals (PCP, Histórico de corridas, Pátio) — 2026-12-15
- O outro sistema (Google Apps Script) liberou uma API **só de leitura**: `engPcp`, `engCorridas`, `engSucata` (POST text/plain
  `{acao, dados:{chave,…}}`; HTTP sempre 200, conferir `ok`; máx. 60 chamadas/min). **A chave e o endereço da API nunca vão no código
  nem no navegador** (repositório público): ficam nos segredos `PROMETALS_CHAVE` e `PROMETALS_API_URL` da ponte no Supabase (projeto da Instrução),
  `supabase/functions/api-prometals/index.ts`, publicada lá com o nome **`super-handler`** (`PONTE` em `api_prometals.js`) e "Verify JWT" desligado. A ponte confere o login do Firebase lendo
  `eng_acessos/<e-mail>` com o token da pessoa (qualquer cadastrado lê as três rotas; não confere por tela). Mudou o arquivo → publicar de novo no Supabase.
- `comum/api_prometals.js`: `lerApi(acao, dados)` e a janela comum (`htmlLeitura()` / `ligarLeitura()`): lê ao abrir, mostra a prévia e só grava em
  "Trazer para o sistema"; a colagem ficou recolhida, de reserva (abre sozinha se a leitura falhar). Cada `lerDaApi()` devolve o mesmo
  formato da colagem: `pcp.js` (botão "Atualizar do PCP"), `historico_fs.js` ("Buscar OPs do FS", últimos 90 dias, sem as canceladas), `patio.js`
  ("Atualizar do pátio", `em` = hora da leitura). No modo local a API não funciona (sem login).
- PCP: `pcp.id` ("IT-0123") vale mais que a chave pedido|código|descrição#n; as coladas antes ganham o id na primeira leitura. Lista vazia da API não mexe no quadro.
- Ainda não usadas: `saidasForno` (o que saiu do pátio para cada FS) e `todos: true` do `engPcp`.

## Cálculo de Liga (`calculo_liga/`)
- `calculo.js`: contas sem tela (carga, composição estimada, saldos dos retornos). `base_liga.js`: dados e ajudantes.
- Telas: `corridas/`, `ficha_corrida/` (ficha + boletim impresso `htmlBoletim` + `retornoAutomatico()`), `amostras_dia/`,
  `retornos/`, `consumo/`, `ligas_normas/`, `sucatas_ferroligas/`.
- **Consumo de materiais** (`consumo/`, pedido do usuário, 2026-12-03; permissão = `corridas`, item `consumo` no menu): soma
  por **mês ou ano** (a semana saiu a pedido do usuário, 2026-12-09) o retorno (Solicitado; a recarga não entra), cada sucata e cada ferroliga
  (`corrida.materiais`), entrada manual e carga total. Filtros: ano, liga, incluir corridas da planilha. Só mostra colunas
  de material usado; clique na linha abre as corridas do período; "Copiar para o Excel" (texto com tabulação).
  **Gráfico** (`desenharGrafico()`, SVG feito à mão, sem biblioteca): colunas empilhadas por período, do mais antigo à esquerda
  (ano escolhido = os 12 meses), ordem fixa Retorno · Sucata · Ferroligas · Retorno manual, cores `--g1..--g4` em `consumo.css`
  (paleta categórica de referência, passo do modo escuro e do claro); dica ao passar o mouse; clique na coluna abre as corridas.
  **Rankings** embaixo (`desenharRankings()`, pedido do usuário, 2026-12-09): Sucatas e Ferroligas mais usadas (kg) e Ligas mais
  fundidas (kg de carga + nº de corridas; some com filtro de liga), maior em cima, até 12 (o resto vira "Outros", que não dita a escala).
- **Sucatas novas** (2026-12-09): `MATERIAIS_NOVOS` em `dados_iniciais.js` (SAE 310 = MP00413, SAE 1045 = MP00085; teores típicos)
  entram uma vez só ao abrir o módulo (`config.liga.materiaisSemeados`); se já houver material com o mesmo número, só completa o MP vazio.
  Até 2026 a sucata 310 ia somada no "Retorno kg" da Controle (fórmula `=272,6+350`, sem ordem): **não** é separada na importação
  (decisão do usuário); de 2027 em diante lança-se a SAE 310 na ficha.
- "Entrada manual" (`corrida.manuais`) aparece na tela como **"Retorno manual"** (pedido do usuário, 2026-12-09; só o nome).
- **Sucata manual** (pedido do usuário, 2026-12-14): sucata só daquela corrida, com composição própria (ex.: SAE 310 chapa), sem criar
  material no cadastro. Fica na mesma lista `corrida.manuais`, com `tipo: 'sucata'` e `mp` (sem `tipo` = Retorno manual); quadro próprio na
  ficha, no boletim sai na Sucata depois das linhas fixas e no Consumo é a coluna de sucata "Sucata manual". Não desconta do "pátio X kg".
- Tela Retornos mostra sempre **todos** (os chips Com saldo, Sem peso, Sem análise e Zerados saíram a pedido do usuário, 2026-12-10;
  os KPIs ficaram só como contagem, sem clique); filtros: liga e busca.
- **Pátio de sucata e retorno** (o outro sistema, pedido do usuário, 2026-12-10; `calculo_liga/patio.js`):
  botão "Atualizar do pátio" (Retornos; pela API). Na colagem de reserva: lista do **modo lista** copiada (Recipiente · Endereço · Tipo · "Liga · lote (kg)" · Dono · Tara · Peso;
  vários lotes na célula quebram a linha; `lerPatio()` aceita também o modo mapa, sem endereço). Lote "49-242" = corrida do retorno
  (`juntarComRetornos()`: refratário-anual do código; mais de um retorno com o nº → desempata pela liga). Grava a lista em
  `eng_config/patio` = `{ em, recipientes, itens }` (regra `edita(retornos|corridas|config)`). Retorno **sem peso** recebe
  kg verificado = pátio + já usado (+ baixa da planilha); o kg verificado de quem já tem peso não muda. Coluna "No pátio" (recipiente · endereço, kg).
  O que não bate (sucata, "Sem lote", "3º LOTE", lote sem retorno) vai no quadro "No pátio sem retorno
  no sistema · sucata" (totais por tipo + liga), só consulta: não cria retorno.
  **Estoque = o do pátio** (pedido do usuário, 2026-12-10: "um estoque só, nunca duplicar"): com lista colada, `aplicarPatio()` (em
  `recalcular()` da base e na Visão geral) faz saldo do retorno = kg no pátio (0 se não está lá) − uso das corridas com
  `fundidaEm` > `patio.em` (as fundidas antes já saíram do pátio); `saldoCalculado` guarda o antigo. `corrida.fundidaEm` = 1º salvar
  com carga (nova ou prevista recebendo carga; as antigas não têm = já no pátio). Ficha: `usoOriginal()` só devolve o uso se ele
  estava descontado (`usoNoSaldo()`); sucata mostra "pátio X kg" (`sucataNoPatio()`: "SAE 430" ↔ "430", só dono Prometals, menos o
  uso posterior). `S.patio` entra no carregamento da base (`chegou('patio')`; erro de leitura = segue sem pátio).
  **Romaneio** (pedido do usuário, 2026-12-11): o romaneio tira o retorno do pátio antes de a corrida ser lançada → com o pátio colado ele fica
  com saldo 0. A ficha mostra os retornos da mesma liga sem saldo no grupo "Já retirados do pátio (romaneio)" (escolhe e digita o peso do
  romaneio no Solicitado; aviso amarelo, não vermelho). O saldo com pátio nunca fica negativo (`Math.max(0, …)` em `aplicarPatio()`).
  **Peso no pátio à mão** (pedido do usuário, 2026-12-11): na janela do retorno, campo "No pátio (kg)" já aberto para digitar
  (vem da lista; sem botão "Mudar", pedido do usuário, 2026-12-14) → `retorno.patioManual = { kg, em }`, que vale enquanto for mais novo que a lista colada (`manualValendo()`, `refDoRetorno()` em
  `patio.js`; saldo = esse kg − uso das corridas fundidas depois dele; `usoNoSaldoDoRetorno()` na ficha). Colar a lista de novo ou
  "Voltar à lista do pátio" volta a valer a lista. Coluna "No pátio" mostra "à mão".
- **Um retorno por corrida** (2026-12-10): código só `ref-anual` (`codigoRetornoDaCorrida()`, `codigoBase()`). `unificarRetornos()`
  (base, ao abrir, quem edita retornos/corridas, dados do servidor) roda `planoUnificarRetornos()`: tira a liga dos códigos e junta
  "6-269" + "6-269-SFK" num só (fica o de código sem liga ou o mais completo; completa peso, análise, relatório, PDF, corridaId,
  certificadoAuto), troca o código em `corrida.retornos`, `retornoGerado`, `controle.retorno/retornoGerado` e `cert.retorno`.
  Toda corrida tem um retorno só (pedido do usuário, 2026-12-11): junta **mesmo com ligas diferentes** ("5-268-A-532" + "5-268"); fica a liga da corrida com aquele nº (sem ela, a do retorno que fica). Roda de novo sozinho se a importação da planilha trouxer códigos com liga.
- Ficha da corrida (2026-12-10): Temperatura só aceita número, com o "°C" fixo escrito no campo (`.com-unidade` em
  `ficha_corrida.css`); Corrida PCP (FS) sempre em maiúsculas (ao digitar e ao salvar).
- **OPs dos produtos** da corrida (pedido do usuário, 2026-12-10; antes marcadas à caneta no FS): campo "OPs dos produtos" na ficha
  (`corrida.opsProdutos`, `lerOps()`), além das "OPs da liga". Botão **"Buscar OPs do FS"** (lista de Corridas; `historico_fs.js`,
  pela API; de reserva, a colagem): lê o "Histórico de Corridas" do outro sistema (Manufatura; blocos FS-0257 · liga, tabela
  # · OP · Cliente · Código · Descrição · Moldes · Peso); cada FS vai para a corrida com o mesmo FS (`numFs()`): `opsProdutos` +
  `produtos` (detalhes, mostrados em tabela na ficha; ao salvar ficam só os das OPs que continuam no campo). Avisa FS sem corrida,
  liga diferente e "N outra OP não aparece por causa da busca". O certificado novo (à mão ou automático) traz `opsProdutos` em OPs Itens.
- **Atualizar do FS** (botão na ficha, pedido do usuário, 2026-12-17): o romaneio mudou no outro sistema → relê só aquele FS (`lerFsDaApi()`), troca
  `opsProdutos` e `produtos` pelos de agora e diz o que entrou/saiu/mudou (`diferencaOps()`); só grava em "Salvar corrida". FS não achado, cancelado ou sem OPs: não mexe.
- Tela Corridas mostra sempre **todas** (chips Aguardando análise, Fora da norma, Previstas e Histórico da planilha saíram, pedido do
  usuário, 2026-12-10); KPIs só contagem.
- Listas de Corridas e de Retornos: em sequência do nº da corrida (ano, nº anual, maior primeiro). O retorno usa a corrida
  ligada ou, nos da planilha, a de mesmo nº refratário + anual. Configurações do módulo: `sistema/configuracoes/` (usa `base_liga.js`).

### Regra da recarga do retorno
Cada item de `corrida.retornos` é `{ codigo, kg, recarga }`:
- `kg` = **Solicitado**: entra na carga do forno e na composição estimada.
- `recarga` = parte que o forneiro separa: **não** entra na carga nem na composição,
  mas **sai do saldo** do retorno.
- Saldo do retorno = kg verificado − baixa da planilha − Σ(**kg + recarga**) das corridas do sistema
  (`saldos()` / `baixaDoRetorno()` em `calculo.js`). Corridas importadas da planilha não contam.
- Tela: ao escolher o retorno, Solicitado = disponível − recarga. Ao digitar a recarga, o Solicitado
  é recalculado, a não ser que tenha sido digitado à mão (`solManual`, só no rascunho, não é salvo;
  apagar o Solicitado volta ao automático). Aviso em vermelho se Solicitado + Recarga passar do disponível.
- Ex.: retorno com 370 kg, recarga 80 → Solicitado 290; a carga soma 290; o saldo final é 0.

### Corridas previstas (pedido do usuário, 2026-12-09)
- Corrida do sistema **sem carga** = prevista (`corridaPrevista()` em `calculo.js`; não há campo gravado, sai da carga). Serve para
  reservar número e OPs antes de fundir (cliente que quer rastreio na peça). Status "Prevista" (não conta em Aguardando análise),
  chip/KPI "Previstas" na lista; a data pode ficar em branco (`ano` gravado; `anoCorrida()`); **não** gera retorno
  (nem pelo botão); fora das Amostras do dia e do Consumo. Lançada a carga e salva, vira corrida normal e o retorno é criado.
- Botão **"Reservar corridas"** (lista de Corridas): liga, quantidade, ano (atual ou o seguinte; a data, se houver, manda),
  data opcional, 1º nº anual e 1º refratário (sugeridos, editáveis) e OPs por linha (1ª OP preenche em sequência; colar coluna
  do Excel); cria as previstas e avança os contadores. **Ano seguinte** (ex.: reservar janeiro/2027 em dezembro, que ainda terá
  corridas): só nº anual + OPs, refratário em branco ("ao fundir") e os contadores não mudam. Na ficha, ao lançar a carga
  numa corrida sem refratário, ele vira o próximo da sequência.

### Numeração das corridas (virada do ano, 2026-12-09; a empresa volta em 06/01/2027 e passa a usar só o sistema)
- **Nº anual recomeça em 1 a cada ano**; nº refratário segue entre os anos (zera só em "Começar novo refratário").
- `eng_config/liga.contadores = { ano, anual, refratario }`. Contador antigo sem `ano`: vale o ano da corrida com aquele nº
  anual (`anoDoContador()`). `proximosNumeros(ano)` = maior anual do ano (contador só se for daquele ano) + 1; refratário =
  maior entre o contador e o das previstas já numeradas + 1.
  `avancarContadores(ano, anual, ref, {fundindo})` (ficha e reserva) só avança: ano mais novo, ou mesmo ano com anual ≥
  (o refratário vai junto); `fundindo` (corrida nova ou prevista recebendo a carga) avança o refratário mesmo com anual
  menor (reservada fundida depois de corridas de nº maior).
- **O id é o do nº com que a corrida nasceu** e não muda se o nº for trocado na ficha (2026-12-14: a 22/285 virou 23/286 e não dava
  para criar outra 285). "Já existe a corrida anual N" olha o **nº atual** (`corridaComNumero()`; ignora as da planilha) e o id da nova
  sai de `idLivre()` (`2026-285` ou, se ocupado, `2026-285-2`). Nunca usar `idCorrida()` para saber se um nº existe.
- Ficha de corrida nova: trocar a data para outro ano troca o nº anual sugerido (se não foi mudado à mão).

### Retorno automático (`retornoAutomatico()` em `ficha_corrida/ficha_corrida.js`)
- Toda corrida **do sistema** (não as importadas e não as previstas) gera/atualiza o seu retorno ao ser salva: código
  **só `ref-anual`** ("17-280"; a liga já aparece ao lado — pedido do usuário, 2026-12-10; antes era `ref-anual-LIGA`), `kgVerificado` 0 até pesar (tela Retornos: KPI "Sem peso verificado"), análise = lida do PDF
  do laboratório **no retorno** (vale mais que `corrida.real`, que só existe nas corridas antigas importadas), `auto: true`, `corridaId`. O código fica em `corrida.retornoGerado`.
- A ficha da corrida **não** tem mais o quadro do laboratório (a corrida sai antes do resultado): ficou só "Retorno e certificado". Status, tabela Norma × composição, boletim e certificado usam a análise do retorno gerado e, sem ela, `corrida.real`.
- Se a liga/número mudar, ou a corrida for excluída, o retorno automático é renomeado/apagado **só** se ainda
  não tiver peso, baixa nem uso em outra corrida. O botão "Atualizar retorno" da ficha serve para peso e código à mão.

### PDF do laboratório (`laudo.js`)
- Botão "Ler PDF do laboratório…" na janela do **retorno** (análise com os 20 elementos + nº do relatório; código
  vazio vira `ref-anual`) e no **certificado** (lado direito: preenche `quimica`; corrida vazia
  vira "34-227"). **Não** fica na ficha da corrida (pedido do usuário).
- `lerLaudo()` lê o certificado de análise da Priner (FOR-LAB-0035) com pdf.js (cdnjs, carregado só quando precisa):
  tabela "Composição / Resultado" (valor → símbolo de x mais próximo), nº do certificado (pela posição: logo abaixo de
  "Certificate Nr.", qualquer formato; no retorno, PDF sem nº **limpa** o campo), emissão, "CORRIDA 34 - 227".
- Confere a corrida do PDF com o código do retorno / a corrida do certificado (pergunta se não bater). Não salva
  sozinho. **No retorno, o PDF fica anexado** (pedido do usuário, 2026-12-03): ao Salvar vai para
  `banco.salvarArquivo(retorno.laudo.chave)` (`laudo_…` em `eng_arquivos`; `retorno.laudo = {chave, nome, tamanho, em}`) e aparece
  como pílula "PDF:" ao lado de "A análise também vai para" (clique abre). Ler outro PDF troca o anexo e **toda** a análise (nada do arquivo
  anterior fica). No certificado não guarda.
- **Padrão do laboratório** (pedido do usuário, 2026-12-17), ordem dos elementos no retorno e no certificado: duas partes, `LAB_1` (C Si Mn P S Cr Mo Ni Al) e `LAB_2`
  (Co Cu Nb Ti V W Pb Sn Fe), valores **como no laudo** ("0,0090", "ND"). B e Mg (`LAB_FORA`)
  só aparecem no retorno, com valor (no certificado nunca). No **retorno**, a tabela é a do laudo (Composição / Especificado / Resultado); no **certificado** o visual é o de sempre
  (cinza, nomes dos elementos, "Conc. obtida (%)") — o usuário não quis a estética mudada, só os elementos; a análise é fixa, sem opção de remover. `retorno.analise` = números (contas); `retorno.analiseTexto` = a escrita do laudo, usada só se bater com o número
  (`valorLab()` em `calculo.js`). Retorno antigo com PDF anexado: `escreverComoNoLaudo()` relê o PDF ao abrir Retornos (só completa a escrita).
- **Arquivo errado** (pedido do usuário, 2026-12-17): "Tirar arquivo e composição" limpa PDF, análise e nº do relatório (vale ao Salvar);
  "Excluir…" pergunta (`perguntarExcluir()`): **só o arquivo e a composição** (grava na hora; o retorno continua, também se já usado em
  corrida) ou **o retorno inteiro** (leva junto o certificado automático ainda em branco; o preenchido fica).
- PDF escaneado (sem texto) não funciona: avisa para digitar à mão.

### Boletim impresso (Ctrl+P / "Imprimir boletim")
Imita a folha "Boletim de Corrida" da planilha, que o forneiro já conhece: uma página A4, Arial,
fundo branco, bordas pretas finas, cabeçalhos cinza.
- Sequência da Carga Metálica: Retorno, Sucata, Ligas; na frente de cada linha, o código MP do NW
  daquele material (na mesma linha, não como legenda solta).
- Sucata: uma linha fixa por sucata do cadastro. Ligas: linhas fixas na ordem da planilha
  (`BOL_LIGAS` em `ficha_corrida.js`: 1 Fe Si … 12 Tungstênio, 13 Fe Mn B/C). "-" quando não usadas.
  O Fe Mn B/C **não** vai na área da sucata (na planilha só ficava lá por falta de espaço).
- Rastreio = FS, sempre com o prefixo "FS-". Ordem Produção = OPs.
- Embaixo da composição, linha "OPs Romaneio" (`corrida.opsProdutos`, "3603 / 3544"; pedido do usuário, 2026-12-11; o nome na folha é esse), antes das Observações.
- Não mudar a ordem nem o layout sem pedido.

### Amostras do dia (`calculo_liga/amostras_dia/`, `etiquetas_amostras.js`)
- Com as corridas de uma data: **etiqueta do saquinho** das amostras (10 × 5 cm; corrida, material, data;
  até 4 corridas por etiqueta), **etiqueta de cada retorno** (meia folha A4, duas por folha, linha tracejada para cortar — ou, marcando "Retornos também em etiqueta 10 × 5", junto com as do saquinho; corrida, material, data, "Peso:" em
  branco, COR = `liga.cor` cadastrada em Ligas e normas ou, sem ela, a tabela `CORES_RETORNO` de
  `etiquetas_amostras.js`, copiada da folha "Cores (retorno)" da fundição; 310 e VC-131 = tambor de retorno de terceiro) e o **formulário A4 do laboratório Priner**
  (LT-FO-023; dados fixos em `config.liga.priner`, botão "Dados do formulário").
- Imprime com páginas nomeadas (`@page etiqueta` 100×50 mm, `@page folhaA4`, `@page folhaRetorno` = A4 sem margem);
  saquinho, retornos e formulário em botões separados (impressoras diferentes). Formato das fotos/docx que o usuário mandou — não mudar sem pedido.
- Letras das etiquetas 10 × 5 aumentadas (pedido do usuário, 2026-12-10): saquinho com `.etq-grade` (auto · minmax(0,1fr) · auto), corrida e
  material 20pt (material com mais de 6 letras, classe `longo`, 15pt), data 15pt; o **material sai em todas as linhas** (antes só quando mudava);
  retorno 10 × 5 (pedido do usuário, 2026-12-10: "310 e data maiores"): `.etq-grade` com colunas do tamanho do texto (auto 1fr auto),
  corrida 21pt, material 21pt (quebra a linha se for comprido), data 15pt, peso 22pt, cor 18pt; a meia folha A4 não muda. Testar no Chrome se mudar tamanho ou colunas (o texto que não cabe vira "…").

### Importação das planilhas (Sistema → Configurações) — `importar_planilhas.js`
- **Calculo de Ligas (.xlsm)** → `lerPlanilha`: ligas, retornos (Dados Retorno), corridas da aba
  Banco de dados (ids `planilha-NNNN`, nº anual deduzido) e contadores.
- **CONTROLE_CORRIDA_ENGENHARIA (.xlsx)** → `lerControle`: abas "Controle Corrida AAAA".
  - "Total Corrida Kg" = carga do forno + recarga; carga importada = total − recarga.
  - Corrida que já veio da Banco de dados é **completada** (não duplicada): mesmo nº da corrida,
    até 7 dias de diferença (as datas das planilhas divergem), confirmando por OP, nº anual, liga ou carga.
    Os dados da Controle ficam em `corrida.controle` e são aplicados por `aplicarControle()` — também
    ao reimportar a Calculo, para não se perderem.
  - **Linha sem carga** (total 0 e nenhum kg), sem data ou com data dos últimos 30 dias (ou futura), da aba do ano atual
    ou do anterior: corrida **reservada** → vira **prevista do sistema** (`origem: 'sistema'`, id `AAAA-NNN` = `idCorrida()`,
    data pode ficar vazia; `out.previstas`). Se o id já existe no sistema, não é mexida. Ao importar, somem as `hist-`/`planilha-`
    sem carga que a planilha não manda mais e a prevista que a planilha agora traz fundida (mesmo ano e nº anual com carga).
    Na aba Banco de dados (Calculo), linha sem carga e sem material é pulada. (Pedido do usuário, 2026-12-09.)
  - As outras viram histórico `hist-AAAA-NNN` (sem estimado). Retorno gerado: pelo código
    "ref-anual-LIGA" do retorno (Dados Retorno não tem nº de relatório).
  - Cabeçalhos com acento ("N° Relatório"): normalizar com NFD antes do `cab()`.
- As planilhas ficam em `planilhas_dados/`, que está no `.gitignore`: o repositório é público,
  **nunca** enviar planilhas para o GitHub.

## Almoxarifado Prometals (`almoxarifado_modelos/` + `modelos_prometals/lista_comercial/`) — modelos da própria Prometals
- No menu, seção Modelos (pedido do usuário): "Almoxarifado modelos" (Prateleiras, Modelos, Ruas abrem embaixo), "Modelos Prometals" (Lista comercial embaixo) e "Modelos de clientes".
- `regras.js` (sem tela), `base_modelos.js`, `importar_planilha.js` (planilha Almoxarifado_Modelos). Telas: `prateleiras/`,
  `modelos/`, `ficha_modelo/`, `ruas_importacao/`; a Lista comercial fica em `modelos_prometals/lista_comercial/` (usa a mesma base).
- Coleções: `eng_modelos` (id = código normalizado por `idModelo()`), `eng_ruas` (id = letra).
- **Código não pode repetir** (o id sai do código; maiúsculas/espaços não contam). Na importação, o
  repetido não entra e vai para os avisos. **Uma posição = um modelo.**
- Situação: `manutencao` (a posição fica reservada) ou, sem isso, disponível com posição /
  fora do estoque sem posição. Botões Manutenção / Voltou gravam no `historico` (só a data, sem destino).
- **PDF do desenho** por código: `banco.salvarArquivo('modelo_<id>')`. No Firebase vai em pedaços na
  coleção `eng_arquivos` (o Storage exige plano pago); no modo local, IndexedDB. Máx. 20 MB.
- **Quem edita**: tela Usuários e acessos (ver a seção no fim). Em `modelos.js`, `ED` muda por rota: Prateleiras,
  Modelos e a ficha seguem `modelos`; Ruas e importação segue `ruas`; Lista comercial é só ver. `MAN` = `manutencao`
  (no Firestore, só grava se a mudança tocar apenas `situacao`, `historico`, `_em`, `_por`).

## Modelos de clientes (`modelos_clientes/`) — modelos que os clientes deixam na empresa
- Pode ser desligado sem apagar nada: `TELAS_DESLIGADAS = ['modelosClientes']` em `casca.js` (ficou desligado de 2026-11-27 até voltar no mesmo dia, pedido do usuário)
  → some do menu e da Visão geral, e a página mostra "sem acesso" (até para o admin). Para voltar: esvaziar a lista.
- Porte do app antigo (artifact do Claude, `app-modelos-clientes/`, no `.gitignore`, só estudo). Mesmas telas e regras:
  `painel/`, `modelos/` (+ `ficha_modelo/?id=`), `devolucoes/` (+ `devolucao/?id=`), `clientes/`, `importar_exportar/`, `configuracoes/`.
  Os dados do app antigo eram de teste: **não** foram migrados.
- `base_mcli.js` (dados, janelas e ações `data-acao` comuns; a tela soma as suas com `registrarAcoes()`), `folha_devolucao.js` (documento de devolução A4 — layout do app antigo, não mudar sem pedido), `fotos.js`,
  `planilha.js` (ler Excel/CSV/colado, montar .xlsx), `modelos_clientes.css`, `logo_doc.jpg` (logo do documento; a impressão fica em `devolucao/devolucao.css`).
- Coleções: `eng_clientes`, `eng_mcli_modelos`, `eng_mcli_eventos`, `eng_mcli_devolucoes`; config (dados da T.M Gastão,
  texto da declaração, prefixos) em `eng_config/modelosClientes`. Ids aleatórios; códigos `MOD-0001` / `DEV-0001`
  (`proximoCodigo()`, prefixo da config). Código do modelo não repete.
- Situações: `na_empresa`, `em_conserto`, `separado` (Aguardando retirada), `devolvido`. Histórico (`tipo`): `entrada`
  (chegada), `conserto` (aberto/concluído; aberto → Em conserto), `ocorrencia`, `movimentacao` (Local / situação),
  `saida` (devolução). Devolução: `emitida` → `entregue` (Registrar retirada: modelos viram Devolvido + evento `saida`)
  ou `cancelada` (modelos voltam para Na empresa; só a cancelada pode ser excluída).
- **Documento de devolução**: impresso pelo navegador (Ctrl+P ou "Imprimir / PDF" na página da devolução), como o boletim.
  **Registro fotográfico** (pedido do usuário, 2026-12-01): um bloco por modelo da tabela, "ANEXO n — MODELO <referência ou código>", na ordem
  dos itens, só com as fotos daquele item (`foto.item`); fotos anexadas só ao documento (item 0) vão em "FOTOS DA RETIRADA". Legenda
  Frente/Traseira/Macho/Entrada/Saída: `tipo`/`fase` gravados na emissão ou, em documento antigo, lidos do cadastro do modelo. Cada bloco é
  uma tabela (o título se repete se passar de página; linhas de fotos não se partem); colunas 1/2/3 pelo nº de fotos, linhas equilibradas.
  O CSS de impressão esconde tudo de `#conteudo` menos `.folha-wrap`. Campos da retirada em branco saem como linha.
- **Fotos** do modelo: `fotos: [{id, tipo, fase}]`, tipo `frente` / `traseira` / `macho` (opcional) / `outra`; `fase: 'saida'` = foto que o
  comercial tira na devolução (sem `fase` = **entrada**: da Instrução de Processo / da chegada). A ficha mostra os dois quadros
  (Entrada por tipo, puxada sozinha da Instrução — ver abaixo — ou pelo botão "Puxar da Instrução de Processo": IP pelo `ip` ou pelo
  código do produto, só as que faltam; Saída = uma galeria só, `tipo: 'outra'`, "Adicionar" para mais fotos; a fase muda na janela da foto); no documento de devolução já vêm marcadas só as de saída, se o modelo tiver;
  a página do produto mostra as de entrada (sem elas, as de saída). Pedido do usuário, 2026-11-30. Reduzidas no
  navegador (~1280 px, ~150 KB JPEG, `reduzir()`) e gravadas com `banco.salvarArquivo('mcli_…')` (no Firebase em pedaços
  em `eng_arquivos`; local: IndexedDB). Eventos e devolução guardam só os ids. Ao remover, o arquivo só é apagado se
  nenhum documento de devolução usar a foto (`apagarFotos()`).
- **Código do produto** (`codProduto`, o mesmo do NW e da Instrução de Processo) e a página de consulta
  **`produto/index.html?codigo=<código>`** (descrição, referência/desenho, cliente, liga, partes, material, localização, situação, fotos
  frente/traseira/macho). A Instrução de Processo vai abrir
  `…/modelos_clientes/produto/index.html?codigo=<código>` (o endereço antigo `…/modelos-clientes/index.html#/produto/<código>` ainda funciona pelo `404.html`; quem abre precisa de login e de "Modelos de clientes" ao menos "Só ver").
- **O que vem da IP** (pedido do usuário, 2026-12-01; só isto): **Dados da Peça** → dados do modelo (só campo vazio) + resumo em  `modelo.instrucao` (nº, data, cliente, código, descrição, liga, aprovação, destino, `temMacho`, revisão atual, `fotos` = slots que a IP tem;  a ficha mostra o quadro "Instrução de Processo" e o que falta, `faltasNaIP()`); **Frente · Traseira · Macho** → fotos de entrada com os bytes  originais (`guardarOriginal()`, sem recomprimir) e `{ origem: 'instrucao', ip, slot }` (selo "IP n"); **Revisão** (`hdr.rev`, `revs[]`, `revFotos[]`)  → eventos `tipo: 'revisao'` no histórico, id `ip-<n>-rev-<k>` (atualiza, não duplica, não apaga; sem Editar/Excluir). Tudo passa por `aplicarIP()`  em `sincronizar_ip.js` (automático, importação manual e botão da ficha). Modelo com código do produto sem IP: avisado (`modelosSemIP()`).
- **Da Instrução de Processo** (`instrucao.js` = leitura do Supabase; `sincronizar_ip.js` = gravação aqui): lê `kv`
  (`ip:<n>:data` + `cfg:ips`; fotos `p:<n>:<slot>` = "@storage" → arquivo `<n>/<slot>.jpg` no bucket `fotos` do Storage do Supabase, ou dataURL nas antigas). A lista de IPs é a mesma da Instrução: IPs "de fábrica" (`SEED_IPS`, 1ª linha do `script.js` publicado
  da Instrução, lido por fetch) menos `cfg:delSeeds`, + `cfg:ips`, + as que têm `ip:<n>:data`. Traz **todas as IPs da categoria
  Terceiros** (pedido do usuário, 2026-12-02; categoria = `cat` em `cfg:ips`, `"interno"` ou, sem `cat`, terceiros — o destino do molde
  não decide mais): cliente (criado pelo nome), `codProduto`, descrição, liga, `ip` = nº, e as fotos
  `caixa_frente`/`caixa_traseira`/`macho` → frente/traseira/macho de **entrada**. IP já trazida (mesmo `ip`, ou mesmo código
  do produto) só completa campos vazios e fotos que faltam. **IPs da categoria Interno** só se **vinculam** ao modelo já cadastrado
  com o mesmo `codProduto` e sem IP — nunca criam modelo; código em várias IPs: vale a de Terceiros ou, sem ela, a mais nova
  (`ipsParaTrazer()`). Modelo criado de IP tem id `ip-<n>` (chegada `ip-<n>-entrada`), para dois navegadores não duplicarem.
  **Automático** (pedido do usuário, 2026-11-30): a Instrução não deixa ler sem login (RLS), então o login é feito **uma vez por
  navegador** (Importar / Exportar → "Conectar…", ou o botão da ficha) e a sessão do Supabase fica no localStorage
  (`pmt-instrucao-sessao`; a senha não). Daí, toda tela do módulo, ao abrir (quem edita), roda `sincronizarAuto()` (no máximo
  a cada 10 min, `pmt_ip_sinc`) e a ficha puxa na hora as fotos de entrada que faltam (`puxarFotosDoModelo()`). Tudo passa
  por uma fila (`naFila`) para não puxar a mesma foto duas vezes. "Desconectar" apaga a sessão. Nunca grava na Instrução.
- Permissão: **uma tela só**, `modelosClientes` (ver/editar), para o módulo inteiro. Regras: `leMcli()` / `editaMcli()`.
  comercial2@ (e o admin) editam: `semearAcessos()` grava o comercial2@ com só `modelosClientes: 'editar'`.

## Certificados (`certificados/`)
- Telas: `lista/` (busca, novo certificado, retornos sem certificado), `certificado/?id=` (a folha), `assinatura_backup/`.
- `folha_certificado.js` (a folha A4 — layout copiado do app antigo / planilha, 12 colunas; não mudar sem pedido),
  `base_certificados.js` (dados, vínculo com o retorno, gravação automática, impressão), `certificados.css` (a folha e a impressão).
- Coleção `eng_certificados` (id do app antigo mantido na importação); assinatura em `eng_config/certificado`.
- **Mais de uma folha** (`folhasDoCert()` em `base_certificados.js`, `certContinuacao()` em `folha_certificado.js`): se não couber
  numa A4 com escala ≥ 0,9, a folha 1 sai completa com os itens que cabem + "Continua na folha seguinte" e o resto
  vai para folhas de continuação (cabeçalho, identificação, itens, assinatura, rodapé). "Página" vira "1 de N"
  quando o campo está no formato "N de N". A assinatura é a imagem de `eng_config/certificado` e sai em todas as folhas.
- Editado direto na folha (contenteditable) e **salva sozinho** ~0,7 s depois de parar de digitar.
- **Baixar PDF** (pedido do usuário, 2026-12-09): `baixarPdf()` em `base_certificados.js` — as mesmas folhas da impressão viram imagem
  (html2canvas, escala 3; o `zoom` vira `transform` no clone) numa A4 do jsPDF (cdnjs, só quando precisa). Um arquivo por
  certificado, nome `Certificado - nº - corrida - cliente.pdf` (`nomePdf()`). Botões: na folha, em cada linha da lista e "dos selecionados".
- **OPs Itens** num padrão só (pedido do usuário, 2026-12-09): `padraoOps()` em `base_certificados.js` → "3583 / 3585" (só se o texto
  for números e separadores; repetidas saem). Na folha e no "Novo certificado": digita a OP e **Enter** põe " / " para a próxima;
  Enter sem OP vai para o campo seguinte; colar uma coluna do Excel entra no padrão. A lista mostra no padrão.
- Ligação com o Cálculo de Liga: `corridaId`. Novo certificado a partir da corrida traz corrida ("ref-anual"),
  material (liga), OP da liga e a **análise do laboratório** (ou do retorno gerado). A conferência usa as
  faixas de "Ligas e normas" (`eng_ligas`) — o app antigo tinha uma lista própria, que não é importada.
- **Vínculo com o retorno (só retorno → certificado)**: `cert.retorno` = código escolhido; vazio = segue o
  `retornoGerado` da corrida ligada; senão o retorno com o mesmo nº de corrida ("48-242" → `48-242` ou `48-242-CF8`);
  `'-'` = sem vínculo (`codigoRetornoDoCert()` em `certificados/auto.js`). `sincronizarQuimica()` leva a
  análise do retorno para `quimica` ao abrir e quando o retorno muda, **menos** os elementos em `cert.quimicaManual`
  (marcados ao digitar/colar na folha ou ao ler o PDF direto no certificado). O certificado **nunca** grava no retorno.
  "Voltar a seguir o retorno" limpa `quimicaManual`. A janela do retorno lista os certificados vinculados.
  Valor diferente do retorno: célula em **vermelho só na tela** (`td.dif`, em `marcarConferencia()`); na impressão sai normal.
- **Certificado automático** (`criarCertificadosAuto()` em `certificados/auto.js`, pedido do usuário): todo retorno com
  análise, que não seja da planilha e que nenhum certificado siga, ganha um certificado (corrida, material, OP da liga se
  houver corrida, análise; cliente/produtos em branco). Roda ao salvar o retorno (Cálculo de Liga) e ao abrir Certificados.
  O retorno guarda `certificadoAuto` = id do certificado: excluído o certificado, **não** é criado de novo.
  Botão "Retornos sem certificado" (lista de Certificados): mostra **todos** os retornos com análise sem certificado
  (`retornosSemCertificado()`), inclusive da planilha e os de certificado excluído, para criar à mão (`criarCertificadosDe()`).
- **Um certificado por corrida, nome sem repetir** (pedido do usuário, 2026-12-17; `auto.js`): `mesmaCorrida()` = mesmo nº (menos se ligados a
  corridas diferentes). O automático tem id fixo `ret-<código>` (duas abas criando juntas gravam o mesmo) e só é criado na tela Certificados com dados do
  servidor; "Novo certificado" de corrida que já tem um abre o existente (outro cliente = Duplicar); `nomeLivre()` põe " (2)". Repetido
  **em branco** (`certIntocado()`) é apagado sozinho ao abrir Certificados (`repetidosEmBranco()`); os preenchidos só ganham o selo "repetido".
  `cert.retorno` que não existe mais cai no de mesma corrida/número. Salvar o retorno já leva a análise aos certificados
  (`levarAosCertificados()` / `opsAnaliseNosCerts()`, menos `quimicaManual`); imprimir/PDF sempre sai com a análise atual do retorno.
- Análise do certificado: 20 elementos = `ELEMENTOS` + `ELEMENTOS_LAB_EXTRA` (P, Co, Pb, Sn, B, Mg, Fe),
  que também aparecem no resultado do laboratório da corrida.
- Importa o backup .json do app antigo (`{sistema:'certificados-prometals', certs, assinatura}`) e liga
  sozinho à corrida pelo texto "33-229" (refratário-anual, data mais próxima, até 120 dias).
- Quem edita: tela `certificados` em Usuários e acessos.

## Demandas da Engenharia (`demandas_engenharia/`) — pedido do usuário, 2026-12-09
- Seção **Engenharia** no topo do menu, **uma tela só**: `demandas/` = quadro **como o Trello** (pedido do usuário, que achou as
  versões com contagens, responsável, previsão, prazo e % complexas demais — **não pôr nada disso de volta sem pedido**).
  Permissão: tela `demandas`. Coleções `eng_demandas` e `eng_demandas_semanas` (observações do relatório por semana, id `2026-W50`).
- Colunas = status: `a_fazer` (coluna **Demandas**) · `planejado` · `andamento` · `concluido` (`STATUS`; `colunaDe()` põe o antigo `aguardando` em
  Em andamento). Arrastar o cartão muda o status (`aplicarStatus()` grava um andamento `auto`; `concluidoEm`). Concluído mostra as
  15 mais recentes ("Mostrar todas"). "+" no alto da coluna = nova demanda interna nela.
  (A versão 2.1.2, com colunas por semana — Demandas · Esta semana · Semana que vem —, foi desfeita a pedido do usuário; ficaram só os
  nomes "Demandas" na coluna e "Demanda" no campo. Os cartões dessa versão podem ter `semana`, que é ignorado.)
- **Cartão e relatório: só o que a impressão do PCP mostra** — OP, Pedido, Cliente, Código, Descrição, Qtd, Liga (`camposPcp()`);
  **sem data de entrega**. Demanda `origem` `'pcp'` ou `'interna'` (layout da fábrica, melhorias…: só o campo "Demanda" = `titulo`).
  Janela da demanda: dados do PCP (só ver), Coluna (o status do quadro), observação e **"Status"** (antes "O que foi feito"; pedido do usuário,
  2026-12-11: `andamentos` sem `auto`, data = hoje). O último status (`ultimoStatus()`) aparece no cartão e na impressão (relatório: os da
  semana ou, sem eles, o último — também na parte 4. Demandas; `statusDa()` em `relatorio.js`).
- **PCP** (`pcp.js`): botão "Atualizar do PCP", pela API; de reserva, **colagem** (cartão Engenharia → selecionar → Ctrl+C). A colagem aceita a tabela da tela
  (OP · Pedido · Cliente · Código · Descrição · Qtd · Liga · Prazo · Moldes · Peso · Processo; colunas achadas pela do **Prazo**,
  a última célula só "dd/mm", não contando da esquerda — a caixinha, o "—" da OP e a seleção começada no meio mudam a contagem;
  só Processo = ENGENHARIA) e a da **impressão** (# · OP · … · Liga; sem data, a Liga é a última célula preenchida). O prazo não
  é guardado. Chave = pedido|código|descrição#nº da repetição (o PCP tem linhas iguais); id `pcp-<chave>`. Recolar atualiza os
  dados do PCP e mantém status/andamento; a que sumiu sai do quadro se ninguém mexeu nela (`intocada()`), senão fica com
  "fora do PCP" (`foraDoPcp`).
- **Relatório da semana** = botão da tela (`relatorio.js`, janela; não é página — o endereço antigo `relatorio_semanal/` vai para
  Demandas pelo `404.html`): com o que está no quadro agora, semana atual (segunda a domingo, nº ISO): 1. Concluídas na semana,
  2. Em andamento, 3. Planejado para a próxima semana, 4. Demandas, 5. Observações. Cada parte é uma tabela no formato da impressão
  do PCP, com o que foi feito na semana embaixo da descrição. Imprimir (A4, `#areaRelatorio`) ou "Copiar texto".

## Instrução de Processo
- Fica no **Supabase** (app separado); no menu é só um atalho externo (tela `instrucao`, só "ver", em Usuários e
  acessos: quem não tem não vê o atalho). Decisão do usuário, para sobrar espaço no Firebase. As pastas `INSTRUÇÃO DE PROCESSO/` e `certificado-analise-main/` são cópias dos
  apps antigos só para estudo (estão no `.gitignore`).

## Testes
Não há Node nem Python na máquina. Para testar, serve-se a pasta com um servidor HTTP simples
(ex.: `HttpListener` em PowerShell) e usa-se o Chrome headless (`--dump-dom`, `--print-to-pdf`).
Com `--virtual-time-budget` o IndexedDB (fotos, PDFs no modo local) **trava**: para isso, abrir o Chrome com
`--remote-debugging-port` e ler/printar pela DevTools (WebSocket em PowerShell), em tempo real.
Para o modo local no teste, o servidor devolve um `config.js` vazio (o de verdade tem o Firebase). O servidor também
deve devolver o `404.html` para endereço inexistente, como o GitHub Pages, para testar os endereços antigos.

## GitHub
Perguntar ao usuário antes de enviar qualquer coisa para o GitHub.

## Usuários e acessos (`sistema/usuarios_acessos/`, `comum/casca.js`, `firestore.rules`)
- **Por enquanto desligado** (pedido do usuário, 2026-11-26): `RESTRINGIR = false` em `casca.js` → todo não-admin
  vê e edita tudo (nível máximo de cada tela), menos Usuários e acessos; no Firebase vale o `firestore_todos.rules`
  (quem tem doc em `eng_acessos` lê/grava todas as `eng_*`). Para restringir: `RESTRINGIR = true` + publicar o `firestore.rules`.
- Pedido do usuário: controlar por **tela** quem vê e quem edita. Coleção `eng_acessos`, id = e-mail em minúsculas:
  `{ email, nome, telas: { corridas: 'editar', retornos: 'ver', … } }` (tela fora da lista = sem acesso).
- Telas = `TELAS` em `casca.js` (corridas, amostras, retornos, ligas, materiais, mapa, modelos, manutencao, comercial, ruas,
  modelosClientes, certificados, demandas, instrucao, config); `niveis`: todas aceitam Sem acesso / Só ver / Editar (pedido do usuário, 2026-11-27).
  Prateleiras: Editar = pôr modelo numa vaga (regra `edita('mapa')` só muda posicao/historico); Lista comercial, Instrução e
  Manutenção: a opção existe, mas Só ver e Editar dão o mesmo onde não há o que gravar (Manutenção: Editar = "Pode registrar").
- Menu (`MENU` em `casca.js`): item com `filhos` = um módulo (Almoxarifado Prometals, Modelos de clientes); os filhos só
  aparecem embaixo quando se está no módulo (`ativo`/`marcarMenu`). Filho com `tela:` usa essa permissão em vez do `id`.
- Administrador = `ADMINS` em `casca.js` = `admin()` no `firestore.rules` (projetos1@): vê e edita tudo e é o único
  que abre Usuários e acessos. Quando ele entra, `semearAcessos()` grava cada pessoa de `ACESSOS_INICIAIS` (qualidade1@,
  comercial2@) **uma vez só**: a lista do que já foi gravado fica em `eng_acessos/_semeados` (se o admin depois remover
  ou mudar a pessoa, não volta). Pessoa nova que precise nascer pronta → acrescentar em `ACESSOS_INICIAIS`.
- `montar()` carrega o acesso antes de desenhar o menu. Use `podeVer(tela)` / `podeEditar(tela)` / `ehAdmin()`.
  Menu e Visão geral só mostram o que a pessoa vê; rota sem acesso → `semAcesso()`; módulo sem nenhuma tela liberada
  nem liga os `ouvirColecao`.
- **Só ver** no Cálculo de Liga: `modoLeitura(true)` põe `.leitura` no conteúdo + faixa azul; um MutationObserver trava
  todo input/select/textarea dentro de `.leitura` que não esteja dentro de `.livre` (busca, filtros, data das amostras),
  e o CSS esconde `.so-ed` (botões de gravar). Janelas: `janela({ soLeitura: !ED })` (some botão com `acao`, Cancelar vira Fechar).
  Botão novo que grava → classe `so-ed`; campo novo de filtro em tela de lista → dentro de `.livre`.
- `firestore.rules`: `ve([telas])` para ler, `edita(tela)` para gravar, lendo `eng_acessos/<e-mail>`. Quem grava em cada
  coleção: ver os comentários do arquivo (ex.: corrida grava o retorno e `eng_config/liga`; certificado só marca
  `certificadoAuto` no retorno). Mudou o arquivo → o usuário tem que colar no Firebase e publicar.
- **Robô do app comercial de pedidos** (`integracao@prometals.co`, 2026-12-03; ponte numa Edge Function do Supabase, senha nos segredos de lá): conta só do
  Firebase Authentication, **sem** doc em `eng_acessos`; as duas regras lhe dão só **leitura** de `eng_modelos`
  (no `firestore_todos.rules`, `cadastrado()` exclui o robô: mesmo cadastrado na tela, não grava).
- `banco.criarLogin()` cria o login de outra pessoa numa 2ª instância do Firebase (não derruba a sessão do admin).
- Teste no modo local como outra pessoa: `localStorage.setItem('pmt_simular', '<email>')` + o doc em `pmt_local:eng_acessos`.
- `casca.js` e `banco.js` são importados com `?v=` (todos com a **mesma** versão — ver "Versão" no começo —, senão viram duas cópias
  e o acesso carregado não é compartilhado).
