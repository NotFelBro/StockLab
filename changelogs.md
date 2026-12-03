# Changelog do StockLab

Este histórico acompanha a evolução da demonstração 1.4 até o StockLab 1.5. As seções preservam o diagnóstico, as propostas de cada etapa, as decisões que mudaram durante o projeto e os resultados registrados na época. Para conhecer o produto atual ou aprender a operá-lo, consulte os documentos abaixo.

[Manual do usuário](docs/manual-do-usuario.md) · [Documentação final do projeto](docs/documentacao-final.md)

## Resumo da evolução

| Etapa | Mudança e decisão |
| --- | --- |
| Diagnóstico da versão 1.4 | Foram identificadas divergências de saldo e valor, perda de dados na gravação e problemas na exclusão de produtos e na busca. As demandas foram agrupadas em D1–D5 no Trello. |
| Primeira implementação | A proposta inicial priorizou saldo, preço e persistência. A execução começou pela gravação local (D3), seguida da baixa de estoque (D1) e da edição de preço e cálculo de valor (D2). |
| Catálogo e rastreabilidade | A proposta de exclusão com confirmação evoluiu para inativação reversível para manter saldo e histórico. O SKU ficou reservado inclusive para produtos inativos. A movimentação passou a guardar o vínculo com o cadastro. |
| Expansão funcional | Entraram inventário, estoque mínimo, relatórios de reposição, exportações, backups e recuperação. A interface recebeu tema claro e escuro, visualização em cards, fundo animado e estados de interação. |
| Primeira versão compartilhada | O estoque central foi implementado em Python e SQLite, com autenticação, administração de operadores e auditoria. A proposta de convites deu lugar ao cadastro aberto com aprovação pelo gestor. |
| Migração de arquitetura | Em 2 de dezembro de 2026, o aplicativo voltou temporariamente ao modo local em JavaScript e os dados legados foram exportados. O compartilhamento voltou com o servidor Node.js e arquivos JSON, mantendo o modo local no navegador. |
| Integração final | Usuários, Auditoria e Meu perfil retornaram ao modo compartilhado. Entraram foto, presença, sincronização de nomes, Gmail fictício e login por nome de exibição. A revisão final alinhou as ações de tabela e cards, preservou categorias importadas e melhorou a navegação pelo gráfico. |

## Ferramentas e fluxo de trabalho

O Trello reuniu demandas, prioridades e evidências. O Figma apoiou o desenho da interface e a prototipagem dos fluxos. O Draw.io registrou as regras de negócio por demanda. O desenvolvimento usou VS Code, com HTML, CSS e JavaScript no navegador, Python e SQLite na etapa anterior de compartilhamento e Node.js e JSON na arquitetura atual.

Git e GitHub preservaram as versões e os arquivos da entrega. As verificações foram feitas no Chrome com dados fictícios e em testes no servidor. Os testes históricos de Python e SQLite estão preservados no Git. Os relatos de execução e as capturas acompanham as demandas nas seções a seguir.

[Quadro no Trello](https://trello.com/b/hODJF9i5/stocklab) · [Protótipo no Figma](https://www.figma.com/design/M2IPAC8CPCrBMuALDtfrmm/StockLab?node-id=38-339) · [Fluxogramas editáveis](docs/modelos/Fluxogramas_StockLab.drawio) · [Repositório no GitHub](https://github.com/NotFelBro/StockLab)

## Registro original do diagnóstico

**Unidade curricular:** Projetos de Software  
**Equipe:** [Felipe Lima Santos (Chefe), e meu agente (confidencial). ]  
**Versão analisada:** 1.4 (demonstração)  
**Versão proposta:** 1.5  
**Data:** 25/11/2026

## 1. Contexto e problema de negócio

O StockLab é um sistema fictício de controle de estoque para um pequeno comércio. A equipe assume a continuidade do projeto após o encerramento do contrato com a empresa anterior. A loja precisa saber quanto tem disponível para vender, registrar entradas e saídas e identificar o que precisa de reposição. Quando saldo, histórico e preços divergem, operadores e gestores passam a tomar decisões com dados incorretos.

A versão 1.4 funciona no navegador. A interface usa HTML e CSS, enquanto o JavaScript aplica as regras de negócio e armazena catálogo e movimentações no `localStorage`. O armazenamento pertence ao navegador utilizado. A versão demonstrativa funciona sem servidor, banco de dados externo ou autenticação.

## 2. Usuários e necessidades

| Perfil | Tarefas e necessidades |
| --- | --- |
| Operador de estoque ou atendente | Localizar o produto correto, conferir a quantidade disponível e registrar movimentações com mensagens claras quando uma operação falhar. |
| Gerente da loja | Acompanhar o valor do estoque, identificar itens para reposição e consultar o histórico para investigar divergências. |

## 3. Funcionalidades existentes

1. **Consultar o painel de estoque.** Exibe indicadores, produtos com estoque baixo e movimentações recentes.
2. **Gerenciar produtos.** Permite cadastrar, editar e excluir itens do catálogo.
3. **Buscar e filtrar produtos.** Permite pesquisar por nome ou SKU e filtrar por categoria.
4. **Registrar e consultar movimentações.** Permite lançar entradas e saídas e consultar o histórico.
5. **Exportar o catálogo em CSV.** Baixa um arquivo com os produtos que correspondem aos filtros ativos.

## 4. Diagnóstico da versão 1.4

A divisão em **Visão geral**, **Produtos**, **Movimentações** e **Sobre o sistema** facilita localizar as tarefas principais. Os dados de demonstração permitem conhecer os fluxos sem instalação. As listas de estoque baixo e de movimentações recentes dão acesso rápido às informações mais usadas.

| Área | Achado | Impacto ou evidência |
| --- | --- | --- |
| Regra de movimentação | A saída é registrada sem baixar o saldo. | Uma saída de uma unidade do Notebook Slim 14 aparece no histórico, mas o saldo permanece em sete. Saídas posteriores podem ser autorizadas com base em um saldo incorreto. |
| Catálogo | A edição do preço é ignorada. | A interface informa que o produto foi atualizado, mas o preço anterior permanece. |
| Painel | O indicador **Valor em estoque** soma preços unitários. | Com os dados iniciais, o cálculo atual resulta em R$ 4.382,10. A soma de preço unitário multiplicado pelo saldo resulta em R$ 25.072,00. |
| Persistência | Uma falha de gravação pode ser exibida como sucesso. | Os dados mudam em memória, a mensagem de sucesso substitui a de erro e a alteração pode desaparecer ao recarregar. |
| Persistência | Uma aba pode sobrescrever alterações de outra. | Ao simular duas entradas de uma unidade partindo de sete, a gravação final ficou com oito e preservou apenas uma entrada. |
| Interface de movimentação | O aviso de estoque insuficiente é renderizado fora da janela de registro. | A janela permanece aberta e o aviso pode ficar atrás dela, longe do campo que o operador precisa corrigir. |
| Catálogo | O comando **Excluir** remove o produto imediatamente. | Um clique acidental pode remover o registro sem confirmação ou opção de desfazer. |
| Busca | A busca diferencia maiúsculas e minúsculas. | Digitar `notebook` ou `inf-101` não encontra `Notebook Slim 14` ou `INF-101`. |
| Histórico | O registro da movimentação guarda apenas o nome do produto. | Renomear um item dificulta relacionar os registros antigos ao cadastro atual. |
| Histórico | Editar a quantidade no cadastro altera o saldo sem registrar uma movimentação. | O gestor perde a trilha necessária para investigar divergências de inventário. |
| Cadastro | O sistema aceita SKUs duplicados. | Se o SKU for o identificador único na loja, a duplicidade pode levar à seleção do item errado. A regra precisa de confirmação. |
| Restauração | **Restaurar dados** usa uma confirmação nativa do navegador e volta aos dados iniciais. | A ação já pede confirmação e apaga as alterações locais. O recurso serve para reiniciar a demonstração. |

**Base do diagnóstico** — leitura de [index.html](index.html), [styles.css](src/client/styles.css), [app.js](src/client/app.js) e das anotações originais da atividade. A baixa de saída, a falha de gravação e o conflito entre abas foram reproduzidos executando o JavaScript com interface e armazenamento simulados. A sobreposição do aviso foi inferida pelo código e ficou sem validação visual no navegador.

## 5. Backlog de correções e melhorias

Os responsáveis abaixo são papéis propostos. A equipe deve associá-los aos integrantes.

| ID | Demanda | Tipo | Contexto e impacto | Prioridade e motivo | Proposta | Responsável pela análise |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Corrigir o registro de saídas de estoque | Correção | O operador registra saídas sem baixa e pode ter dificuldade para ver erros. | Alta, pois o saldo é central para a operação. | Gravar a baixa junto com a movimentação e mostrar o saldo disponível e o aviso junto ao campo **Quantidade**. | Integrante 1 |
| D2 | Corrigir a edição de preços e o valor total de estoque | Correção | O cadastro mantém o preço antigo e o painel mostra um total incompatível com as quantidades. | Alta, pois o gestor depende desses valores. | Persistir o novo preço e somar `preço unitário × saldo` de cada produto. | Integrante 2 |
| D3 | Evitar perda de dados na gravação local | Correção | Falhas de armazenamento são mascaradas e abas podem sobrescrever alterações. | Alta, pois operações confirmadas podem desaparecer. | Mostrar sucesso após gravar, preservar o formulário em caso de falha e impedir que uma cópia desatualizada sobrescreva registros mais recentes. | Integrante 3 |
| D4 | Preservar o histórico e proteger a exclusão de produtos | Melhoria | A exclusão é imediata, o vínculo do histórico depende do nome e o saldo pode mudar sem ajuste registrado. | Média, pois afeta a investigação de divergências e aumenta o risco de exclusão acidental. | Preservar o vínculo pelo ID, registrar ajustes com motivo e pedir confirmação com nome e SKU antes de excluir. | Integrante 1 |
| D5 | Facilitar a busca e confirmar a regra de unicidade do SKU | Melhoria e dúvida de requisito | Diferenças de maiúsculas prejudicam a busca e códigos repetidos dificultam a identificação. | Média, pois a unicidade depende de decisão do cliente. | Ignorar diferenças de maiúsculas e minúsculas na busca e impedir duplicidades se o cliente confirmar a regra. | Integrante 2 |

### Evidência do backlog

[Quadro StockLab no Trello](https://trello.com/b/hODJF9i5/stocklab)

Na captura fornecida em 25/11/2026, a coluna **BackLog** reúne os achados, **Ideias/pendências** contém cinco propostas de evolução e **Planejado** contém as cinco demandas consolidadas. O recorte da versão 1.5 é definido na seção 7.

## 6. Ideias de evolução para o front-end e a camada de dados

| Prioridade | Ideia | Front-end | Regras e dados |
| --- | --- | --- | --- |
| Alta | Compartilhar o estoque entre operadores e gestores | Criar login e exibir ações conforme o perfil. | Usar API e banco central, aplicar permissões e gravar saldo e movimentação na mesma transação. |
| Alta | Fazer inventário físico e conciliar divergências | Criar uma tela de contagem e revisão das diferenças antes da confirmação. | Registrar a contagem e gerar ajustes rastreáveis com motivo, data e responsável. |
| Alta | Definir estoque mínimo por produto | Incluir o campo no cadastro e oferecer um filtro para itens que precisam de reposição. | Armazenar o limite por produto e comparar com o saldo atual. |
| Média | Consultar e exportar movimentações por período | Adicionar filtros por data, produto e tipo de operação e exportar a consulta. | Consultar o histórico pelo ID do produto e gerar o CSV com os filtros aplicados. |
| Média | Fazer backup e recuperar dados do estoque | Mostrar a data da última cópia e permitir revisar os dados antes da restauração. | Criar cópias do catálogo e do histórico e validar a integridade antes de recuperar os registros. |

## 7. Proposta para a versão 1.5

**Objetivo** — tornar confiáveis o saldo, a gravação local e o valor do estoque exibido.

**Escopo da primeira entrega** — D1, D3 e D2, nessa ordem de prioridade. A saída afeta a operação diária, a gravação protege os registros confirmados e a correção de preço torna o catálogo e o painel confiáveis para o gestor.

**Fora do escopo da 1.5** — D4 fica para uma próxima entrega porque exige definir como tratar exclusões e os registros antigos. D5 fica para depois porque a duplicidade depende da regra de SKU do cliente e a busca atual permite localizar itens pelo texto exato. As cinco ideias da seção 6 permanecem como evolução futura. A versão 1.5 usa a arquitetura local.

### Sequência de atividades e esforço

| Ordem | Atividade | Responsáveis e estimativa | Resultado esperado |
| --- | --- | --- | --- |
| 1 | Corrigir saídas e apresentar o erro de quantidade no formulário (D1) | Integrante 1: 3 h · Integrante 2: 1 h | O histórico e o saldo refletem a mesma saída. Uma tentativa acima do saldo exibe um aviso no formulário. |
| 2 | Tratar falhas de gravação e conflitos entre abas (D3) | Integrante 3: 5 h · Integrante 1: 1 h | A confirmação corresponde à gravação concluída e uma aba desatualizada não sobrescreve a versão mais recente. |
| 3 | Corrigir preço e total e revisar os três fluxos (D2) | Integrante 2: 3 h · Integrantes 1 e 3: 1 h cada | O preço editado é mantido após recarregar e o painel calcula o total com preços e saldos atuais. |

**Esforço estimado** — Integrante 1: 5 h · Integrante 2: 4 h · Integrante 3: 6 h. Total de **15 horas-pessoa** de implementação e revisão. A estimativa assume três integrantes e dados fictícios.

**Recursos** — computadores, Chrome ou Edge, VS Code, arquivos do projeto, armazenamento local do navegador e Trello para acompanhamento. Utilizar um perfil de navegador separado para revisar falhas e conflitos com os dados de demonstração.

| Risco | Medida de prevenção |
| --- | --- |
| A mudança na gravação pode impedir a abertura de dados criados na versão 1.4. | Verificar a compatibilidade com registros existentes e revisar o fluxo de recarregamento antes da entrega. |
| Uma aba aberta com dados antigos pode entrar em conflito com outra durante a evolução. | Verificar concorrência com duas abas e orientar o operador a atualizar os dados quando a operação precisar ser refeita. |

## 8. Perguntas pendentes para o cliente

1. O SKU deve ser único mesmo quando o produto foi desativado?
2. Quem pode excluir produtos ou ajustar o saldo? Um produto com movimentações pode ser excluído ou deve ser desativado?
3. O indicador financeiro deve considerar preço de venda ou custo de aquisição?
4. Qual deve ser o limite inicial de estoque mínimo e quem pode alterá-lo?
5. Quantas pessoas precisam acessar o estoque ao mesmo tempo e em quantos computadores?
6. Quanto tempo de histórico a loja precisa conservar e qual perda de dados seria aceitável em uma recuperação?

## 9. Correções implementadas na versão 1.5

As três demandas priorizadas foram implementadas na ordem D3, D1 e D2. As seções anteriores registram o diagnóstico da versão 1.4 e a sequência inicialmente proposta.

| Ordem | Demanda | Comportamento na versão 1.5 |
| --- | --- | --- |
| 1 | D3 — Evitar perda de dados na gravação local | O sistema só confirma uma alteração depois que ela é gravada. Se a gravação falhar, o estado anterior é preservado e os formulários permanecem abertos com os campos preenchidos e uma mensagem de erro. Se outra aba já tiver alterado os dados, a gravação desatualizada é bloqueada e o usuário recebe uma orientação para recarregar a página antes de refazer a operação. |
| 2 | D1 — Corrigir o registro de saídas de estoque | O saldo e a movimentação são gravados juntos. O formulário informa o saldo disponível para o produto selecionado. Se a quantidade solicitada ultrapassar esse saldo, o aviso aparece junto ao campo **Quantidade** e a operação é rejeitada. |
| 3 | D2 — Corrigir a edição de preços e o valor total de estoque | O novo preço unitário é salvo na edição do produto e permanece após recarregar a página. O indicador **Valor em estoque** soma o preço unitário multiplicado pelo saldo de cada produto. Produtos com saldo zero contribuem com R$ 0,00. |

A proteção entre abas usa a API Web Locks para executar a comparação e a gravação no armazenamento local sob o mesmo bloqueio. A versão 1.5 continua lendo os dados da versão 1.4 pela mesma chave de armazenamento.

### Validação

Foram verificados com interface e armazenamento simulados a leitura de dados da versão 1.4, a rejeição de saída acima do saldo, a preservação do formulário após falha de gravação, a nova tentativa bem-sucedida, o bloqueio de uma gravação concorrente, a persistência do preço após recarga e o cálculo do total com saldo zero.

A conferência visual no navegador e o teste com duas abas reais permanecem pendentes. O Chrome não iniciou no ambiente de execução. Os anexos do Figma e do draw.io também não estavam acessíveis na sessão, portanto a implementação seguiu os critérios deste documento e o layout existente.

## 10. Código implementado por demanda

Os trechos abaixo correspondem à implementação local da versão 1.5. Os arquivos vinculados contêm o código executável completo. As seções de diagnóstico e planejamento registram o escopo inicialmente proposto. Esta seção inclui também as alterações posteriores em D4 e D5.

### D3 — Segurança da gravação local

Em [app.js](src/client/app.js), a aplicação carrega a cópia persistida na mesma chave usada pela versão 1.4. A função `persist()` obtém um bloqueio exclusivo com Web Locks e compara o conteúdo atual com a cópia que originou a alteração. Só atualiza a memória depois de gravar o conjunto completo. O retorno indica se a tela pode fechar o formulário e confirmar a operação.

```javascript
  const KEY = 'stocklab.demo.v14';
  let data = initialData();
  let savedSnapshot;
  let notifyOnLoad = false;

  try {
    const snapshot = localStorage.getItem(KEY);
    if (snapshot !== null) {
      const saved = JSON.parse(snapshot);
      if (!Array.isArray(saved?.products) || !Array.isArray(saved?.movements)) {
        throw new Error('Dados locais inválidos.');
      }
      data = saved;
    }
    savedSnapshot = snapshot;
  } catch {
    notifyOnLoad = true;
  }

  async function persist(nextData, reportError = notify) {
    const expectedSnapshot = savedSnapshot;
    try {
      return await navigator.locks.request(KEY, () => {
        if (expectedSnapshot === undefined) {
          reportError('Não foi possível carregar os dados locais. Recarregue a página antes de salvar.');
          return false;
        }
        if (localStorage.getItem(KEY) !== expectedSnapshot) {
          reportError('O estoque mudou em outra aba. Confira seus dados e recarregue a página antes de refazer a operação.');
          return false;
        }

        const snapshot = JSON.stringify(nextData);
        localStorage.setItem(KEY, snapshot);
        savedSnapshot = snapshot;
        data = nextData;
        return true;
      });
    } catch {
      reportError('Não foi possível salvar os dados neste navegador. Tente novamente.');
      return false;
    }
  }
```

Se a leitura inicial falhar, o aviso é exibido após a renderização.

```javascript
  if (notifyOnLoad) notify('Não foi possível carregar os dados locais.');
```

### D1 — Registro de saídas de estoque

Em [app.js](src/client/app.js), o formulário informa o saldo do produto selecionado. O envio valida a quantidade e prepara o saldo e a movimentação para uma única gravação via D3. A função compartilhada `appendMovement()`, documentada em D4, monta o registro de histórico.

```javascript
  function updateMovementBalance() {
    const id = Number($('move-product').value);
    const product = data.products.find(item => item.id === id);
    $('move-balance').textContent = product ? `Saldo disponível: ${number(product.stock)} unidade(s).` : '';
    $('move-quantity-error').textContent = '';
    $('move-quantity').removeAttribute('aria-invalid');
  }

  function openMovement() {
    if (!data.products.length) {
      notify('Cadastre um produto antes de movimentar.');
      return;
    }
    $('movement-form').reset();
    $('movement-error').textContent = '';
    $('move-product').innerHTML = data.products.map(product =>
      `<option value="${product.id}">${escape(product.name)} · ${escape(product.sku)}</option>`
    ).join('');
    updateMovementBalance();
    $('movement-dialog').showModal();
  }

  async function saveMovement(event) {
    event.preventDefault();
    updateMovementBalance();
    const reportError = message => { $('movement-error').textContent = message; };
    reportError('');

    const id = Number($('move-product').value);
    const type = $('move-type').value;
    const quantity = Number($('move-quantity').value);
    const note = $('move-note').value.trim();
    const product = data.products.find(item => item.id === id);
    if (!product || !['entrada', 'saida'].includes(type)) {
      reportError('Verifique os dados da movimentação.');
      return;
    }

    const stock = product.stock + (type === 'saida' ? -quantity : quantity);
    const quantityError = !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(stock)
      ? 'Informe uma quantidade inteira válida.'
      : stock < 0 ? 'A quantidade solicitada supera o estoque disponível.' : '';
    if (quantityError) {
      $('move-quantity-error').textContent = quantityError;
      $('move-quantity').setAttribute('aria-invalid', 'true');
      $('move-quantity').focus();
      return;
    }

    const products = data.products.map(item => item.id === id ? {...item, stock} : item);
    const movements = appendMovement(product, type, quantity, note);
    if (!await persist({...data, products, movements}, reportError)) return;
    render();
    $('movement-dialog').close();
    notify('Movimentação registrada com sucesso.');
  }
  $('move-btn').addEventListener('click',openMovement);$('movement-form').addEventListener('submit',saveMovement);
  $('move-product').addEventListener('change', updateMovementBalance);
  $('move-type').addEventListener('change', updateMovementBalance);
  $('move-quantity').addEventListener('input', updateMovementBalance);
```

Em [index.html](index.html), o diálogo inclui o saldo disponível e o aviso junto ao campo **Quantidade**.

```html
  <dialog id="movement-dialog" class="dialog"><form id="movement-form" method="dialog" class="dialog-inner"><div class="dialog-top"><div><span class="label-overline">OPERAÇÃO</span><h2>Nova movimentação</h2></div><button type="button" class="close-btn" data-close="movement-dialog" aria-label="Fechar">✕</button></div><div class="form-grid"><label class="full">Produto<select id="move-product" required></select></label><label>Tipo de operação<select id="move-type"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></label><label>Quantidade<input id="move-quantity" type="number" min="1" step="1" required value="1" aria-describedby="move-balance move-quantity-error"><span id="move-balance" class="form-hint" aria-live="polite"></span><span id="move-quantity-error" class="form-error" role="alert"></span></label><label class="full">Observação<input id="move-note" maxlength="80" placeholder="Ex.: Reposição do fornecedor"></label></div><p id="movement-error" class="form-error" role="alert"></p><div class="dialog-actions"><button type="button" class="button ghost" data-close="movement-dialog">Cancelar</button><button type="submit" class="button primary">Registrar movimentação</button></div></form></dialog>
```

### D2 — Edição de preços e valor em estoque

A função `saveProduct()` em [app.js](src/client/app.js) valida e inclui o preço no cadastro que será gravado via D3. O trecho mostra também a integração com D4 para registrar ajustes de saldo. A linha de renderização do indicador soma os preços em centavos multiplicados pelos saldos e converte o total para reais.

```javascript
  async function saveProduct(event) {
    event.preventDefault();
    const reportError = message => { $('product-error').textContent = message; };
    reportError('');

    const id = Number($('product-id').value);
    const name = $('input-name').value.trim();
    const sku = $('input-sku').value.trim();
    const category = $('input-category').value;
    const price = Number($('input-price').value);
    const stock = Number($('input-stock').value);

    if (!name || !sku || !Number.isFinite(price) || price < 0 || !Number.isSafeInteger(stock) || stock < 0) {
      reportError('Revise os campos do produto.');
      return;
    }
    const original = data.products.find(product => product.id === id);
    if (id && !original) {
      reportError('Este produto não está mais no catálogo.');
      return;
    }

    let movements = data.movements;
    if (original && stock !== original.stock) {
      const reason = $('input-adjustment-reason').value.trim();
      if (!reason) {
        reportError('Informe o motivo do ajuste de estoque.');
        $('input-adjustment-reason').focus();
        return;
      }
      movements = appendMovement(original, 'ajuste', stock - original.stock, reason);
    }

    const fields = {name, sku, category, price, stock};
    const products = id
      ? data.products.map(product => product.id === id ? {...product, ...fields} : product)
      : [...data.products, {id: Math.max(0, ...data.products.map(product => product.id)) + 1, ...fields}];

    if (!await persist({...data, products, movements}, reportError)) return;
    render();
    $('product-dialog').close();
    notify(id ? 'Produto atualizado.' : 'Produto cadastrado.');
  }
    $('metric-value').textContent=money(data.products.reduce((cents, product) => cents + Math.round(product.price * 100) * product.stock, 0) / 100);
```

### D4 — Histórico, ajuste de saldo e proteção da exclusão

Em [app.js](src/client/app.js), `appendMovement()` guarda o ID e o nome do produto no momento do registro. A edição de saldo usa essa função para salvar um ajuste com diferença, motivo e data. Movimentações antigas continuam legíveis com o nome armazenado originalmente. As duas listas exibem o tipo **Ajuste** e o sinal da diferença.

```javascript
  function movementDetails(movement) {
    if (movement.type === 'ajuste') {
      return {label: 'Ajuste', icon: '↔', sign: movement.quantity > 0 ? '+' : '', style: 'low'};
    }
    if (movement.type === 'saida') {
      return {label: 'Saída', icon: '↗', sign: '-', style: 'low'};
    }
    return {label: 'Entrada', icon: '↙', sign: '+', style: 'good'};
  }

  function appendMovement(product, type, quantity, note) {
    const movement = {
      id: Math.max(0, ...data.movements.map(item => item.id)) + 1,
      productId: product.id,
      product: product.name,
      type,
      quantity,
      note,
      date: new Date().toISOString()
    };
    return [...data.movements, movement];
  }

  function render(){
    $('metric-products').textContent=number(data.products.length);
    $('metric-units').textContent=number(data.products.reduce((sum,p)=>sum+p.stock,0));
    $('metric-value').textContent=money(data.products.reduce((cents, product) => cents + Math.round(product.price * 100) * product.stock, 0) / 100);
    $('metric-alerts').textContent=number(data.products.filter(p=>p.stock<5).length);
    const low=data.products.filter(p=>p.stock<5).sort((a,b)=>a.stock-b.stock);
    $('low-stock-list').innerHTML=low.length?low.map(p=>`<div class="item-row"><div><div class="item-name">${escape(p.name)}</div><div class="item-sub">${escape(p.sku)} · ${escape(p.category)}</div></div><span class="qty-tag">${number(p.stock)} unidade(s)</span></div>`).join(''):'<div class="empty">Nenhum produto em atenção neste momento.</div>';
    const latest=[...data.movements].reverse().slice(0,4);
    $('recent-movements').innerHTML = latest.length ? latest.map(movement => {
      const {label, icon, sign, style} = movementDetails(movement);
      const date = new Date(movement.date).toLocaleDateString('pt-BR');
      return `<div class="item-row">
        <div class="movement-meta">
          <span class="movement-type ${style === 'low' ? 'saida' : ''}">${icon}</span>
          <div><div class="item-name">${escape(movement.product)}</div><div class="item-sub">${label} · ${date}</div></div>
        </div>
        <strong>${sign}${number(movement.quantity)}</strong>
      </div>`;
    }).join('') : '<div class="empty">Ainda não há movimentações registradas.</div>';
    renderProducts();
    renderMovements();
  }
  function renderMovements() {
    $('movement-table').innerHTML = data.movements.length ? [...data.movements].reverse().map(movement => {
      const {label, style} = movementDetails(movement);
      const date = new Date(movement.date).toLocaleString('pt-BR');
      const quantity = movement.type === 'ajuste' && movement.quantity > 0
        ? `+${number(movement.quantity)}`
        : number(movement.quantity);

      return `<tr>
        <td>${date}</td>
        <td><strong>${escape(movement.product)}</strong></td>
        <td><span class="state-badge ${style}">${label}</span></td>
        <td>${quantity}</td>
        <td>${escape(movement.note || '—')}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="5">Nenhuma movimentação registrada.</td></tr>';
  }

  function updateAdjustmentReason() {
    const id = Number($('product-id').value);
    const product = data.products.find(item => item.id === id);
    const stock = $('input-stock').value;
    const needsReason = Boolean(product && stock !== '' && Number(stock) !== product.stock);

    $('adjustment-reason-field').hidden = !needsReason;
    $('input-adjustment-reason').disabled = !needsReason;
    $('input-adjustment-reason').required = needsReason;
  }

  function openProduct(id) {
    $('product-form').reset();
    $('product-error').textContent = '';
    const product = data.products.find(item => item.id === id);
    $('product-dialog-title').textContent = product ? 'Editar produto' : 'Novo produto';
    $('product-id').value = product?.id ?? '';
    $('input-name').value = product?.name ?? '';
    $('input-sku').value = product?.sku ?? '';
    $('input-category').value = product?.category ?? 'Informática';
    $('input-price').value = product?.price ?? '';
    $('input-stock').value = product?.stock ?? '';
    updateAdjustmentReason();
    $('product-dialog').showModal();
  }
  $('add-btn').addEventListener('click',()=>openProduct());$('product-form').addEventListener('submit',saveProduct);
  $('input-stock').addEventListener('input', updateAdjustmentReason);
```

O formulário de produto em [index.html](index.html) inclui o motivo de ajuste, que aparece quando o saldo de um produto cadastrado é alterado. A confirmação de exclusão está na seção de interface compartilhada abaixo.

```html
  <dialog id="product-dialog" class="dialog"><form id="product-form" method="dialog" class="dialog-inner"><div class="dialog-top"><div><span class="label-overline">CATÁLOGO</span><h2 id="product-dialog-title">Novo produto</h2></div><button type="button" class="close-btn" data-close="product-dialog" aria-label="Fechar">✕</button></div><input type="hidden" id="product-id"><div class="form-grid"><label class="full">Nome do produto<input id="input-name" required maxlength="70" placeholder="Ex.: Mouse sem fio"></label><label>Código (SKU)<input id="input-sku" required maxlength="20" placeholder="Ex.: ACE-015"></label><label>Categoria<select id="input-category"><option>Informática</option><option>Escritório</option><option>Acessórios</option></select></label><label>Preço unitário (R$)<input id="input-price" type="number" step="0.01" min="0" required></label><label>Quantidade<input id="input-stock" type="number" step="1" min="0" required></label><div id="adjustment-reason-field" class="full" hidden><label>Motivo do ajuste<input id="input-adjustment-reason" maxlength="80" placeholder="Ex.: Contagem de inventário" disabled></label></div></div><p id="product-error" class="form-error" role="alert"></p><div class="dialog-actions"><button type="button" class="button ghost" data-close="product-dialog">Cancelar</button><button type="submit" class="button primary">Salvar produto</button></div></form></dialog>
```

### D5 — Busca por nome e SKU

Em [app.js](src/client/app.js), a busca remove espaços das extremidades e ignora maiúsculas e minúsculas, preservando o filtro por categoria. A exportação usa o mesmo conjunto filtrado. A unicidade do SKU depende de confirmação da regra de negócio e permanece pendente.

```javascript
  const normalizeSearch = text => text.trim().toLocaleLowerCase('pt-BR');

  function filtered() {
    const query = normalizeSearch($('search-input').value);
    const category = $('category-filter').value;

    return data.products.filter(product =>
      (!category || product.category === category) &&
      (normalizeSearch(product.name).includes(query) || normalizeSearch(product.sku).includes(query))
    );
  }
  $('search-input').addEventListener('input',renderProducts);$('category-filter').addEventListener('change',renderProducts);
```

### D3 e D4 — Cards de confirmação no StockLab

O mesmo diálogo apresenta o aviso de restauração ou o nome e o SKU do produto. **Cancelar** fecha o card. Na restauração, a confirmação executa a gravação segura de D3. Na exclusão, a confirmação informa que a política ainda está pendente. Durante a operação, os botões são desativados para evitar envios duplicados, e as falhas aparecem dentro do próprio card.

```javascript
  let confirmedAction;

  function openConfirmation({title, message, label, kind, action}) {
    const dialog = $('confirmation-dialog');
    dialog.dataset.kind = kind;
    $('confirmation-title').textContent = title;
    $('confirmation-message').textContent = message;
    $('confirmation-submit').textContent = label;
    $('confirmation-error').textContent = '';
    confirmedAction = action;
    dialog.showModal();
  }

  function requestProductRemoval(id) {
    const product = data.products.find(item => item.id === id);
    if (!product) return;

    openConfirmation({
      kind: 'delete',
      title: 'Excluir produto?',
      message: `Tem certeza de que deseja excluir "${product.name}" (SKU ${product.sku})?`,
      label: 'Confirmar exclusão',
      action: async reportError => {
        reportError('Exclusão indisponível até a definição da política de exclusão de produtos.');
        return false;
      }
    });
  }

  async function restoreDemoData(reportError) {
    if (!await persist(initialData(), reportError)) return false;

    $('search-input').value = '';
    $('category-filter').value = '';
    render();
    notify('Dados da demonstração restaurados.');
    return true;
  }

  async function submitConfirmation(event) {
    event.preventDefault();
    const button = $('confirmation-submit');
    if (button.disabled) return;

    const reportError = message => { $('confirmation-error').textContent = message; };
    reportError('');
    button.disabled = true;
    $('confirmation-cancel').disabled = true;
    try {
      if (await confirmedAction(reportError)) $('confirmation-dialog').close();
    } finally {
      button.disabled = false;
      $('confirmation-cancel').disabled = false;
    }
  }
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  $('product-table').addEventListener('click',e=>{const edit=e.target.closest('[data-edit]'),remove=e.target.closest('[data-remove]');if(edit)openProduct(Number(edit.dataset.edit));if(remove)requestProductRemoval(Number(remove.dataset.remove));});
  $('reset-btn').addEventListener('click', () => {
    openConfirmation({
      kind: 'restore',
      title: 'Restaurar os dados iniciais da demonstração?',
      message: 'As alterações feitas neste navegador serão perdidas.',
      label: 'Restaurar dados',
      action: restoreDemoData
    });
  });
  $('confirmation-form').addEventListener('submit', submitConfirmation);
  $('confirmation-dialog').addEventListener('cancel', event => {
    if ($('confirmation-submit').disabled) event.preventDefault();
  });
```

Em [index.html](index.html), o card usa um diálogo com título, descrição, aviso acessível e foco inicial em **Cancelar**. As referências do CSS e do JavaScript incluem uma versão para atualizar os recursos em cache.

```html
  <link rel="stylesheet" href="styles.css?v=1.5-confirmacao">
  <script defer src="app.js?v=1.5-confirmacao"></script>
  <dialog id="confirmation-dialog" class="dialog" aria-labelledby="confirmation-title" aria-describedby="confirmation-message">
    <form id="confirmation-form" class="dialog-inner">
      <div class="confirmation-icon" aria-hidden="true"></div>
      <h2 id="confirmation-title"></h2>
      <p id="confirmation-message" class="confirmation-message"></p>
      <p id="confirmation-error" class="form-error" role="alert"></p>
      <div class="dialog-actions">
        <button type="button" class="button ghost" id="confirmation-cancel" data-close="confirmation-dialog" autofocus>Cancelar</button>
        <button type="submit" class="button destructive" id="confirmation-submit"></button>
      </div>
    </form>
  </dialog>
```

Em [styles.css](src/client/styles.css), o CSS apresenta os avisos dos formulários e define as variações de restauração e exclusão, o fundo desfocado e a animação com suporte a movimento reduzido.

```css
.form-hint {
  color: #59637a;
  font-weight: 400;
}

.form-error {
  color: #a52f2b;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

p.form-error:empty {
  margin: 0;
}

.form-error:empty {
  height: 0;
}

.form-grid input[aria-invalid="true"] {
  border-color: #a52f2b;
}

#confirmation-dialog {
  --confirmation-accent: #5749c6;
  --confirmation-hover: #4638a8;
  --confirmation-tint: #eeebff;
  max-width: 450px;
  border: 1px solid #e4e1f6;
  border-radius: 20px;
}

#confirmation-dialog[data-kind="delete"] {
  --confirmation-accent: #a52f2b;
  --confirmation-hover: #852521;
  --confirmation-tint: #fceae8;
}

#confirmation-dialog[open] {
  animation: confirmation-enter 220ms ease-out both;
}

#confirmation-dialog::backdrop {
  background: rgb(9 18 37 / 54%);
  backdrop-filter: blur(4px);
  animation: confirmation-backdrop 180ms ease-out;
}

#confirmation-form {
  border-top: 4px solid var(--confirmation-accent);
}

.confirmation-icon {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  margin-bottom: 17px;
  border-radius: 16px;
  background: var(--confirmation-tint);
  color: var(--confirmation-accent);
  font-size: 31px;
  font-weight: 700;
  line-height: 1;
}

.confirmation-icon::before {
  content: "↻";
}

[data-kind="delete"] .confirmation-icon::before {
  content: "!";
}

#confirmation-title {
  font-size: 22px;
  letter-spacing: -.35px;
}

.confirmation-message {
  color: #525e72;
  line-height: 1.55;
  margin: 10px 0 0;
  overflow-wrap: anywhere;
}

#confirmation-error:not(:empty) {
  background: #fceae8;
  padding: 10px 12px;
  border-radius: 8px;
}

#confirmation-dialog .dialog-actions {
  flex-wrap: wrap;
}

#confirmation-dialog .button {
  transition: background-color 150ms ease, box-shadow 150ms ease;
}

#confirmation-dialog .destructive {
  background: var(--confirmation-accent);
  color: #fff;
}

#confirmation-dialog .destructive:hover {
  background: var(--confirmation-hover);
}

#confirmation-dialog .button:focus-visible {
  outline: 2px solid var(--confirmation-accent);
  outline-offset: 3px;
}

#confirmation-dialog .button:disabled {
  cursor: wait;
  opacity: .65;
}

@keyframes confirmation-enter {
  from { opacity: 0; transform: translateY(12px) scale(.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes confirmation-backdrop {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  #confirmation-dialog[open],
  #confirmation-dialog::backdrop {
    animation: none;
  }

  #confirmation-dialog .button {
    transition: none;
  }
}
```

### Identificação da versão

A versão 1.5 é identificada no cabeçalho e na seção **Sobre** de [index.html](index.html), no comentário inicial de [app.js](src/client/app.js) e na primeira linha de [LEIA-ME.txt](LEIA-ME.txt).

```html
        <section class="hero"><div><div class="eyebrow">SISTEMA DE GESTÃO · VERSÃO 1.5</div><h1 id="page-title">Visão geral do estoque</h1><p id="page-description">Acompanhe os produtos, o saldo disponível e as últimas movimentações.</p></div><div class="hero-actions"><button class="button ghost" id="reset-btn" title="Voltar aos dados iniciais">↻ Restaurar dados</button><button class="button primary" id="add-btn">＋ Novo produto</button></div></section>
        <section class="tab-content hidden" id="tab-movimentacoes"><div class="panel"><div class="panel-head"><div><h2>Histórico de movimentações</h2><p>Entradas, saídas e ajustes registrados na aplicação.</p></div><button class="button primary compact" id="move-btn">＋ Registrar movimentação</button></div><div class="table-wrap"><table><thead><tr><th>Data</th><th>Produto</th><th>Operação</th><th>Quantidade</th><th>Observação</th></tr></thead><tbody id="movement-table"></tbody></table></div></div></section>
        <section class="tab-content hidden" id="tab-sobre"><div class="panel info-panel"><div class="label-overline">SOBRE O STOCKLAB</div><h2>Uma solução simples para pequenos estoques</h2><p>O StockLab é um sistema fictício de controle de produtos para um comércio de bairro. Esta versão foi disponibilizada à equipe que assumirá a continuidade do projeto.</p><div class="info-grid"><div><b>Versão</b><span>1.5 (demonstração)</span></div><div><b>Armazenamento</b><span>Local neste navegador</span></div><div><b>Público</b><span>Operadores e gestores</span></div><div><b>Manutenção</b><span>Nova equipe de projeto</span></div></div><h3>Solicitação da empresa</h3><p>A empresa deseja melhorar a confiabilidade das informações, reduzir dificuldades operacionais e planejar a próxima versão. A equipe precisa conhecer o produto antes de propor alterações.</p><div class="note">Esta aplicação é um cenário de aprendizagem. Nenhum dado é enviado para servidores externos.</div></div></section>
```

```javascript
/* StockLab v1.5 - cenário fictício para continuidade de projeto. */
```

```text
STOCKLAB - VERSAO 1.5 | SISTEMA FICTICIO PARA ANALISE DE PROJETO
```

### Registro das próximas alterações

A cada mudança de código, atualizar esta documentação na mesma entrega. Registrar a demanda, os arquivos alterados, os trechos implementados, a finalidade e a forma de validação. Quando houver uma regra de negócio pendente ou uma verificação que ainda precise ser feita, indicar o que falta.

## 11. Implementação das cinco ideias do Trello

Os cinco cards foram incorporados ao código da versão 1.5. O modo local continua disponível. O modo compartilhado requer o servidor Python e duas contas para demonstrar os perfis. [Instruções de execução](LEIA-ME.txt)

### Ideia 1 — Compartilhar o estoque entre operadores e gestores

O servidor usa SQLite como fonte central dos dados. A senha é validada com scrypt, a sessão usa um cookie HttpOnly e o servidor confere o perfil em cada ação de gravação. O operador consulta e registra entradas e saídas. O gestor também atualiza o catálogo, executa inventários e administra backups. A transação usa uma revisão para rejeitar gravações desatualizadas. A interface consulta alterações a cada cinco segundos enquanto nenhum formulário está aberto. A inicialização ocorre no primeiro acesso de um gestor e usa os dados de demonstração. [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py) · [app.js](src/client/app.js) · [index.html](index.html)

A rota abaixo autentica, carrega o estado ou persiste saldo e movimentações na mesma transação.

```python
    def route(self, conn, method, path):
        if method == 'POST' and path == '/api/login':
            body = self.payload()
            name = body.get('name')
            password = body.get('password')
            require(label(name, 80) and label(password, 256), 'Usuário ou senha inválidos.', 401)
            row = conn.execute('SELECT * FROM users WHERE name = ?', (name,)).fetchone()
            salt = row['salt'] if row else bytes(16)
            digest = password_digest(password, salt)
            require(row is not None and hmac.compare_digest(digest, row['password']),
                    'Usuário ou senha inválidos.', 401)
            token = secrets.token_urlsafe(32)
            expires = int(time.time()) + SESSION_SECONDS
            with conn:
                conn.execute('DELETE FROM sessions WHERE expires <= ? OR token = ?',
                             (int(time.time()), token_digest(self.session_token())))
                conn.execute('INSERT INTO sessions VALUES (?, ?, ?)', (token_digest(token), name, expires))
            secure = '; Secure' if self.server.scheme == 'https' else ''
            return {'name': name, 'role': row['role']}, (
                f'stocklab={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={SESSION_SECONDS}{secure}'
            )
        user = self.user(conn)
        if method == 'GET' and path == '/api/stock':
            return dict(current(conn), user=user), None
        if method == 'POST' and path == '/api/logout':
            with conn:
                conn.execute('DELETE FROM sessions WHERE token = ?', (token_digest(self.session_token()),))
            secure = '; Secure' if self.server.scheme == 'https' else ''
            return {}, 'stocklab=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' + secure
        if method == 'POST' and path == '/api/stock':
            body = self.payload()
            with conn:
                conn.execute('BEGIN IMMEDIATE')
                base = current(conn)
                require(base['revision'] == body.get('revision'),
                        'O estoque mudou. Atualize a página antes de refazer a operação.', 409)
                candidate = apply_change(user, base['data'], body.get('data'), body.get('action'))
                revision = base['revision'] + 1
                conn.execute('INSERT OR REPLACE INTO stock VALUES (1, ?, ?)', (revision, encode(candidate)))
            return {'data': candidate, 'revision': revision}, None
        require(user['role'] == 'gestor', 'Esta ação requer perfil de gestor.', 403)
```

A interface detecta o modo servido, realiza o login e atualiza as ações disponíveis. A gravação no modo local continua usando o caminho de D3 da seção 10.

```javascript
  const shared = document.documentElement.dataset.shared === 'true';
  let account;
  let revision = 0;

  async function persist(nextData, reportError = notify, action) {
    if (shared) {
      try {
        applySharedState(await api('stock', {revision, data: nextData, action}));
        return true;
      } catch (error) {
        reportError(error.message);
        return false;
      }
    }
  // No modo local, a função continua com o fluxo de D3.
  }

  async function api(path, body) {
    let response;
    try {
      response = await fetch(`/api/${path}`, body === undefined ? {} : {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
      });
    } catch {
      throw new Error('Não foi possível conectar ao servidor StockLab.');
    }
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error);
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function applySharedState(result) {
    data = result.data;
    revision = result.revision;
  }

  function showLogin(message = '') {
    account = null;
    data = null;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    $('workspace').classList.add('hidden');
    $('login-screen').classList.remove('hidden');
    $('login-error').textContent = message;
    $('login-name').focus();
  }

  async function loadShared() {
    let result = await api('stock');
    if (!result.data) {
      if (result.user.role !== 'gestor') {
        showLogin('Peça a um gestor para entrar e inicializar o estoque.');
        return;
      }
      try {
        const initialized = await api('stock', {
          revision: result.revision, data: initialData(), action: 'initialize'
        });
        result = {...initialized, user: result.user};
      } catch (error) {
        if (error.status !== 409) throw error;
        result = await api('stock');
      }
    }

    account = result.user;
    applySharedState(result);
    const manager = account.role === 'gestor';
    $('account-label').textContent = `${account.name} · ${manager ? 'Gestor' : 'Operador'}`;
    $('logout-btn').classList.remove('hidden');
    $('reset-btn').classList.add('hidden');
    $('add-btn').classList.toggle('hidden', !manager);
    $('inventory-btn').classList.toggle('hidden', !manager);
    $('backup-tab').classList.toggle('hidden', !manager);
    $('environment-label').textContent = 'Estoque compartilhado';
    $('environment-detail').textContent = 'Dados no servidor StockLab';
    $('storage-label').textContent = 'Banco central do StockLab';
    $('login-screen').classList.add('hidden');
    $('workspace').classList.remove('hidden');
    tab('inicio');
  }

  async function refreshShared() {
    if (!account || document.querySelector('dialog[open]')) return;
    const previousAccount = account;
    try {
      const result = await api('stock');
      if (account !== previousAccount) return;
      if (result.revision > revision && !document.querySelector('dialog[open]')) {
        applySharedState(result);
        render();
      }
    } catch (error) {
      if (error.status === 401 && account === previousAccount) showLogin(error.message);
    }
  }

  async function signIn(event) {
    event.preventDefault();
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      await api('login', {
        name: $('login-name').value.trim(), password: $('login-password').value
      });
      await loadShared();
    } catch (error) {
      showLogin(error.message);
    } finally {
      $('login-password').value = '';
      if (button) button.disabled = false;
    }
  }

  async function signOut() {
    try {
      await api('logout', {});
      showLogin();
    } catch (error) {
      if (error.status === 401) showLogin();
      else notify(error.message);
    }
  }
```

```html
  <section class="login-screen hidden" id="login-screen">
    <form id="login-form" class="panel login-card">
      <span class="brand-icon" aria-hidden="true">S.</span>
      <h1>Entrar no StockLab</h1>
      <label>Usuário<input id="login-name" autocomplete="username" required maxlength="80"></label>
      <label>Senha<input id="login-password" type="password" autocomplete="current-password" required maxlength="256"></label>
      <p id="login-error" class="form-error" role="alert"></p>
      <button type="submit" class="button primary">Entrar</button>
    </form>
  </section>
```

### Ideia 2 — Fazer inventário físico e conciliar divergências

O gestor seleciona um produto, informa a contagem e o motivo, e revisa a diferença antes de confirmar. A contagem é registrada mesmo quando o saldo físico coincide com o sistema. Se houver diferença, a mesma gravação atualiza o saldo e registra um ajuste com ID do produto, motivo, data e responsável. No modo local, o responsável é informado no formulário. No servidor, a data e o responsável vêm da sessão autenticada. [app.js](src/client/app.js) · [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py)

```javascript
  function renderInventories() {
    const inventories = data.inventories ?? [];
    $('inventory-history').innerHTML = [...inventories].reverse().map(count => `<tr>
      <td>${new Date(count.date).toLocaleString('pt-BR')}</td>
      <td>${escape(count.product)}</td>
      <td>${number(count.previous)}</td>
      <td>${number(count.counted)}</td>
      <td>${escape(count.reason)}</td>
      <td>${escape(count.responsible)}</td>
    </tr>`).join('') || '<tr><td colspan="6">Nenhuma contagem registrada.</td></tr>';
  }

  function inventoryProduct() {
    return data.products.find(product => product.id === Number($('inventory-product').value));
  }

  function showInventoryDifference() {
    const product = inventoryProduct();
    if (!product) return;
    const count = $('inventory-count').value;
    const difference = Number(count) - product.stock;
    $('inventory-comparison').textContent = `Saldo no sistema: ${number(product.stock)}.` +
      (count !== '' ? ` Diferença: ${difference > 0 ? '+' : ''}${number(difference)}.` : '');
  }

  function openInventory() {
    if (!data.products.length) {
      notify('Cadastre um produto antes de conferir o inventário.');
      return;
    }
    $('inventory-form').reset();
    $('inventory-error').textContent = '';
    $('inventory-product').innerHTML = productOptions();
    $('inventory-responsible-field').classList.toggle('hidden', shared);
    $('inventory-responsible').required = !shared;
    showInventoryDifference();
    $('inventory-dialog').showModal();
  }

  function reviewInventory(event) {
    event.preventDefault();
    const product = inventoryProduct();
    const count = Number($('inventory-count').value);
    const reason = $('inventory-reason').value.trim();
    const responsible = account?.name ?? $('inventory-responsible').value.trim();
    if (!product || $('inventory-count').value === '' || !Number.isSafeInteger(count) || count < 0 ||
        !reason || !responsible) {
      $('inventory-error').textContent = 'Informe a contagem, o motivo e o responsável.';
      return;
    }

    const difference = count - product.stock;
    const record = {
      productId: product.id, product: product.name, previous: product.stock, counted: count,
      reason, responsible, date: new Date().toISOString()
    };
    const products = data.products.map(item => item === product ? {...item, stock: count} : item);
    const movements = difference === 0
      ? data.movements
      : appendMovement(product, 'ajuste', difference, reason, responsible);
    const candidate = {...data, products, movements, inventories: [...(data.inventories ?? []), record]};
    openConfirmation({
      kind: 'restore',
      title: 'Confirmar contagem de inventário?',
      message: `${product.name} · saldo atual: ${number(product.stock)}, contagem: ${number(count)}, diferença: ${difference > 0 ? '+' : ''}${number(difference)}. Motivo: ${reason}. Responsável: ${responsible}.`,
      label: 'Salvar contagem',
      action: async reportError => {
        if (!await persist(candidate, reportError, 'inventory')) return false;
        $('inventory-dialog').close();
        render();
        notify('Contagem registrada.');
        return true;
      }
    });
  }
```

```python
        if action == 'inventory':
            require(len(new_counts) == 1)
            count = new_counts[0]
            product = next((p for p in products if p['id'] == count['productId']), None)
            require(product is not None and count['previous'] == product['stock'] and
                    count['product'] == product['name'])
            difference = count['counted'] - count['previous']
            expected = [dict(p, stock=count['counted']) if p == product else p for p in products]
            require(candidate['products'] == expected)
            require(len(added) == int(difference != 0))
            if added:
                require(added[0]['type'] == 'ajuste' and added[0].get('productId') == product['id'] and
                        added[0]['quantity'] == difference and added[0]['note'] == count['reason'])
```

```html
  <dialog id="inventory-dialog" class="dialog" aria-labelledby="inventory-title">
    <form class="dialog-inner" id="inventory-form">
      <h2 id="inventory-title">Conferir inventário</h2>
      <div class="form-grid inventory-fields">
        <label class="full">Produto<select id="inventory-product" required></select></label>
        <label>Contagem física<input id="inventory-count" type="number" step="1" min="0" required></label>
        <label id="inventory-responsible-field">Responsável<input id="inventory-responsible" maxlength="80"></label>
        <label class="full">Motivo<input id="inventory-reason" maxlength="80" required></label>
      </div>
      <p id="inventory-comparison" class="confirmation-message" aria-live="polite"></p>
      <p id="inventory-error" class="form-error" role="alert"></p>
      <div class="dialog-actions">
        <button type="button" class="button ghost" data-close="inventory-dialog">Cancelar</button>
        <button type="submit" class="button primary">Revisar contagem</button>
      </div>
    </form>
  </dialog>
```

### Ideia 3 — Definir estoque mínimo por produto

O cadastro grava um mínimo inteiro a partir de zero. Produtos antigos usam 5 até que alguém defina outro valor. O painel e o filtro de reposição consideram o saldo abaixo do limite. O catálogo apresenta o mínimo ao lado da quantidade atual. [app.js](src/client/app.js) · [index.html](index.html)

```javascript
  const minimumOf = product => product.minimum ?? 5;
  const needsRestock = product => product.stock < minimumOf(product);
  const status = p => p.stock===0 ? ['Sem estoque','zero'] : needsRestock(p) ? ['Estoque baixo','low'] : ['Disponível','good'];
    $('metric-alerts').textContent=number(data.products.filter(needsRestock).length);
    const low=data.products.filter(needsRestock).sort((a,b)=>a.stock-b.stock);
    $('input-minimum').value = product ? minimumOf(product) : 5;
    const minimum = Number($('input-minimum').value);
        !Number.isSafeInteger(minimum) || minimum < 0) {
    const fields = {name, sku, category, price, stock, minimum};
  $('replenishment-filter').addEventListener('change', renderProducts);

  function filtered() {
    const query = normalizeSearch($('search-input').value);
    const category = $('category-filter').value;
    const replenish = $('replenishment-filter').checked;

    return data.products.filter(product =>
      (!category || product.category === category) && (!replenish || needsRestock(product)) &&
      (normalizeSearch(product.name).includes(query) || normalizeSearch(product.sku).includes(query))
    );
  }
```

### Ideia 4 — Consultar e exportar movimentações por período

O histórico aceita data inicial e final inclusive, produto por ID e tipo de operação. Movimentações antigas que guardam apenas o nome continuam visíveis quando a consulta abrange todos os produtos. Tela e CSV usam o mesmo filtro. A exportação inclui o responsável quando registrado. [app.js](src/client/app.js) · [index.html](index.html)

```javascript
  function localDay(value) {
    const date = new Date(value);
    const pad = part => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function filteredMovements() {
    const start = $('history-start').value;
    const end = $('history-end').value;
    const product = $('history-product').value;
    const type = $('history-type').value;
    const invalidPeriod = Boolean(start && end && start > end);
    $('history-error').textContent = invalidPeriod ? 'A data final deve ser igual ou posterior à inicial.' : '';
    if (invalidPeriod) return [];

    return data.movements.filter(movement => {
      const date = localDay(movement.date);
      return (!start || date >= start) && (!end || date <= end) &&
        (!product || String(movement.productId) === product) && (!type || movement.type === type);
    }).reverse();
  }

  function renderHistoryOptions() {
    const select = $('history-product');
    const selected = select.value;
    const products = new Map();
    for (const movement of data.movements) {
      if (movement.productId) products.set(movement.productId, movement.product);
    }
    for (const product of data.products) products.set(product.id, `${product.name} · ${product.sku}`);
    select.innerHTML = '<option value="">Todos</option>' +
      [...products].map(([id, name]) => `<option value="${escape(id)}">${escape(name)}</option>`).join('');
    select.value = products.has(Number(selected)) ? selected : '';
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map(row => row.map(value => {
      const text = String(value ?? '');
      const safe = typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
      return '"' + safe.replace(/"/g, '""') + '"';
    }).join(';')).join('\r\n');
    downloadFile(filename, new Blob(['\ufeff' + csv], {type: 'text/csv;charset=utf-8'}));
  }

  function downloadFile(filename, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
    notify('Exportação concluída.');
  }

  function exportCsv() {
    const header = ['Código', 'Nome', 'Categoria', 'Preço', 'Estoque', 'Estoque mínimo'];
    const rows = filtered().map(p => [p.sku, p.name, p.category, p.price, p.stock, minimumOf(p)]);
    downloadCsv('stocklab-produtos.csv', [header, ...rows]);
  }

  function exportMovements() {
    const movements = filteredMovements();
    if ($('history-error').textContent) return;
    const header = ['Data', 'ID do produto', 'Produto', 'Operação', 'Quantidade', 'Observação', 'Responsável'];
    const rows = movements.map(m => [
      new Date(m.date).toLocaleString('pt-BR'), m.productId, m.product,
      movementDetails(m).label, m.quantity, m.note, m.responsible
    ]);
    downloadCsv('stocklab-movimentacoes.csv', [header, ...rows]);
  }
```

```html
          <div class="filters history-filters">
            <label>De<input id="history-start" type="date"></label>
            <label>Até<input id="history-end" type="date"></label>
            <label>Produto<select id="history-product"><option value="">Todos</option></select></label>
            <label>Operação<select id="history-type"><option value="">Todas</option><option value="entrada">Entrada</option><option value="saida">Saída</option><option value="ajuste">Ajuste</option></select></label>
            <button type="button" class="button ghost compact" id="history-export">⇩ Exportar movimentações</button>
          </div>
          <p id="history-error" class="form-error filter-message" role="alert"></p>
```

### Ideia 5 — Fazer backup e recuperar dados do estoque

O servidor cria cópias automáticas diárias enquanto está ativo. O gestor também pode criar, revisar e baixar cópias JSON e carregar um arquivo para recuperação. O servidor confere o formato, a integridade SHA-256 e a estrutura antes de restaurar. A restauração exige a revisão vigente e preserva uma cópia do estado anterior na mesma transação. O arquivo baixado permite recuperação em outro banco. Contas e sessões pertencem ao banco usado e ficam fora da cópia do estoque. [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py) · [app.js](src/client/app.js) · [index.html](index.html)

```python
def make_backup(conn):
    row = conn.execute('SELECT payload FROM stock WHERE id = 1').fetchone()
    require(row is not None, 'Ainda não há dados para copiar.', 409)
    raw = row['payload']
    validate(json.loads(raw))
    cursor = conn.execute('INSERT INTO backups(created, payload, checksum) VALUES (?, ?, ?)',
                          (int(time.time()), raw, token_digest(raw)))
    return cursor.lastrowid


def backup_loop(path, stop):
    while not stop.is_set():
        try:
            with closing(database(path)) as conn, conn:
                conn.execute('BEGIN IMMEDIATE')
                last = conn.execute('SELECT MAX(created) FROM backups').fetchone()[0] or 0
                if current(conn)['data'] is not None and time.time() - last >= BACKUP_SECONDS:
                    make_backup(conn)
        except (sqlite3.Error, ApiError, ValueError) as error:
            print(f'Falha no backup automático: {error}', flush=True)
        stop.wait(60)

        if method == 'GET' and path == '/api/backups':
            rows = conn.execute('SELECT id, created FROM backups ORDER BY created DESC, id DESC')
            return [dict(row) for row in rows], None
        if method == 'POST' and path == '/api/backups':
            with conn:
                return {'id': make_backup(conn)}, None
        if method == 'POST' and path == '/api/recovery/preview':
            backup = self.unpack_backup(self.payload().get('backup'))
            return dict(backup, revision=current(conn)['revision']), None
        if method == 'POST' and path == '/api/recovery':
            body = self.payload()
            backup = self.unpack_backup(body.get('backup'))
            return self.restore_backup(conn, backup, body.get('revision')), None
        if path.startswith('/api/backups/'):
            identifier = int(path.rsplit('/', 1)[1])
            if method == 'POST':
                body = self.payload()
                backup = self.read_backup(conn, identifier)
                return self.restore_backup(conn, backup, body.get('revision')), None
            return dict(self.read_backup(conn, identifier), revision=current(conn)['revision']), None
        raise ApiError(HTTPStatus.NOT_FOUND, 'Rota não encontrada.')

    @staticmethod
    def restore_backup(conn, backup, expected_revision):
        with conn:
            conn.execute('BEGIN IMMEDIATE')
            base = current(conn)
            require(base['revision'] == expected_revision,
                    'O estoque mudou. Revise os dados novamente.', 409)
            if base['data'] is not None:
                make_backup(conn)
            revision = base['revision'] + 1
            conn.execute('INSERT OR REPLACE INTO stock VALUES (1, ?, ?)',
                         (revision, encode(backup['data'])))
        return {'data': backup['data'], 'revision': revision}

    @staticmethod
    def unpack_backup(archive):
        require(isinstance(archive, dict) and archive.get('format') == 'stocklab-backup-v1',
                'Formato de backup inválido.')
        raw = archive.get('payload')
        checksum = archive.get('checksum')
        require(integer(archive.get('created')) and archive['created'] <= 253402300799 and isinstance(raw, str) and
                isinstance(checksum, str) and len(checksum) == 64 and checksum.isascii() and
                hmac.compare_digest(checksum, token_digest(raw)),
                'O backup falhou na verificação de integridade.', 409)
        data = json.loads(raw)
        validate(data)
        return {'created': archive['created'], 'data': data, 'archive': archive}

    @classmethod
    def read_backup(cls, conn, identifier):
        row = conn.execute('SELECT * FROM backups WHERE id = ?', (identifier,)).fetchone()
        require(row is not None, 'Backup não encontrado.', 404)
        archive = {'format': 'stocklab-backup-v1', 'created': row['created'],
                   'payload': row['payload'], 'checksum': row['checksum']}
        return dict(cls.unpack_backup(archive), id=row['id'])
```

```javascript
  let reviewedBackup;

  function clearBackupReview() {
    reviewedBackup = null;
    $('backup-review').classList.add('hidden');
  }

  async function loadBackups() {
    try {
      const backups = await api('backups');
      const select = $('backup-list');
      clearBackupReview();
      select.innerHTML = backups.map(backup =>
        `<option value="${backup.id}">${backupDate(backup.created)}</option>`
      ).join('');
      $('backup-last').textContent = backups.length
        ? `Último backup: ${backupDate(backups[0].created)}` : 'Nenhum backup disponível.';
      $('backup-preview').disabled = backups.length === 0;
      $('backup-error').textContent = '';
    } catch (error) {
      $('backup-error').textContent = error.message;
    }
  }

  const backupDate = created => new Date(created * 1000).toLocaleString('pt-BR');

  async function createBackup() {
    try {
      await api('backups', {});
      await loadBackups();
      notify('Backup criado.');
    } catch (error) {
      $('backup-error').textContent = error.message;
    }
  }

  async function previewBackup() {
    const selected = $('backup-list').value;
    if (!selected) return;
    clearBackupReview();
    $('backup-error').textContent = '';
    try {
      const backup = await api(`backups/${selected}`);
      if ($('backup-list').value !== selected) return;
      renderBackupPreview(backup);
    } catch (error) {
      $('backup-error').textContent = error.message;
    }
  }

  function renderBackupPreview(backup) {
    reviewedBackup = backup;
    const {products, movements, inventories = []} = backup.data;
    $('backup-summary').textContent = `Cópia de ${backupDate(backup.created)} com ${products.length} produto(s), ${movements.length} movimentação(ões) e ${inventories.length} contagem(ns).`;
    $('backup-products').innerHTML = products.map(product =>
      `<li>${escape(product.name)} · ${escape(product.sku)} · ${number(product.stock)} unidade(s)</li>`
    ).join('');
    $('backup-movements').innerHTML = movements.map(movement =>
      `<li>${escape(movement.product)} · ${movementDetails(movement).label} · ${number(movement.quantity)} · ${new Date(movement.date).toLocaleString('pt-BR')}</li>`
    ).join('');
    $('backup-review').classList.remove('hidden');
  }

  async function previewUploadedBackup() {
    const input = $('backup-file');
    const file = input.files[0];
    if (!file) return;
    clearBackupReview();
    $('backup-error').textContent = '';
    try {
      if (file.size > 7 * 1024 * 1024) throw new Error('O arquivo de backup é muito grande.');
      let archive;
      try {
        archive = JSON.parse(await file.text());
      } catch {
        throw new Error('O arquivo selecionado não contém um backup JSON válido.');
      }
      renderBackupPreview(await api('recovery/preview', {backup: archive}));
    } catch (error) {
      $('backup-error').textContent = error.message;
    } finally {
      input.value = '';
    }
  }

  function downloadBackup() {
    if (!reviewedBackup) return;
    const archive = reviewedBackup.archive;
    downloadFile(`stocklab-backup-${archive.created}.json`,
      new Blob([JSON.stringify(archive)], {type: 'application/json'}));
  }

  function restoreBackup() {
    const backup = reviewedBackup;
    if (!backup) return;
    openConfirmation({
      kind: 'restore',
      title: 'Restaurar esta cópia?',
      message: `A cópia de ${backupDate(backup.created)} vai substituir o estoque compartilhado. Uma cópia do estado atual será criada antes da troca.`,
      label: 'Restaurar cópia',
      action: async reportError => {
        try {
          const result = backup.id
            ? await api(`backups/${backup.id}`, {revision: backup.revision})
            : await api('recovery', {revision: backup.revision, backup: backup.archive});
          applySharedState(result);
          render();
          await loadBackups();
          notify('Backup restaurado.');
          return true;
        } catch (error) {
          reportError(error.message);
          return false;
        }
      }
    });
  }
```

```html
        <section class="tab-content hidden" id="tab-backups"><div class="panel info-panel">
          <h2>Cópias de segurança</h2>
          <p id="backup-last" role="status"></p>
          <div class="backup-actions">
            <button type="button" class="button primary" id="backup-create">Criar backup agora</button>
            <label>Backup<select id="backup-list"></select></label>
            <button type="button" class="button ghost" id="backup-preview">Revisar cópia</button>
            <label>Abrir arquivo de backup<input id="backup-file" type="file" accept=".json,application/json"></label>
          </div>
          <p id="backup-error" class="form-error" role="alert"></p>
          <div id="backup-review" class="hidden">
            <p id="backup-summary"></p>
            <details><summary>Produtos da cópia</summary><ul id="backup-products"></ul></details>
            <details><summary>Histórico da cópia</summary><ul id="backup-movements"></ul></details>
            <button type="button" class="button ghost" id="backup-download">Baixar cópia</button>
            <button type="button" class="button ghost" id="backup-restore">Restaurar esta cópia</button>
          </div>
        </div></section>
```

### Interface

O CSS reutiliza os painéis, botões e diálogos do StockLab no login, nos filtros, no inventário e na área de backups. [styles.css](src/client/styles.css)

```css
.login-screen {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: radial-gradient(at top left, #e3dfff, var(--bg) 60%);
}

.login-card {
  width: min(100%, 390px);
  padding: 30px;
  display: grid;
  gap: 16px;
}

.login-card label,
.history-filters label,
.backup-actions label {
  display: grid;
  gap: 6px;
  color: #525e72;
  font-size: 12px;
  font-weight: 700;
}

.login-card input,
.history-filters input,
.backup-actions select {
  min-height: 42px;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 8px 10px;
  background: #fff;
  font: inherit;
}

.history-filters,
.backup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: end;
}

.filter-check {
  display: flex;
  align-items: center;
  gap: 6px;
}

.filter-message {
  margin-inline: 24px;
}

.inventory-history,
.inventory-fields,
#backup-review {
  margin-top: 18px;
}

#backup-review details {
  margin: 10px 0;
}
```

### Validação

- API e SQLite em memória. Foram verificados login, sessão, permissões, gravação de saldo e histórico, rejeição de revisão antiga, inventário com e sem diferença, rejeição de backup adulterado, revisão e restauração de cópia portátil.
- Interface e armazenamento simulados. Foram verificados revisão de contagem, registro do ajuste, alerta de reposição, filtros de histórico e correspondência entre tabela e CSV.
- A abertura do servidor via socket e a navegação entre dois computadores permanecem pendentes de teste neste ambiente.

## 12. Revisão de implementação da Aula 03 — 27/11/2026

A revisão usou Chrome em um perfil temporário com os dados de demonstração e duas abas abertas pelo `index.html`. O modo compartilhado foi executado em HTTP local com contas de teste e um banco SQLite temporário. No Trello, os cinco cartões estavam em **Em andamento** e atribuídos a **delima**.

| Demanda | Arquivos conferidos | Evidência e resultado |
| --- | --- | --- |
| [D1 — Saídas de estoque](https://trello.com/c/ESnk0MlX) | `app.js`, `index.html`, `styles.css`, `server.py` | Uma saída de 8 unidades com saldo 7 manteve o diálogo aberto, exibiu o aviso no campo **Quantidade** e preservou os dados. Uma saída de 1 baixou o saldo para 6 e entrou no histórico. A saída também funcionou com perfil operador no modo compartilhado. |
| [D2 — Preço e valor do estoque](https://trello.com/c/XZz2sgY8) | `app.js`, `index.html`, `server.py` | O total inicial foi R$ 25.072,00. Com o notebook a R$ 100,00 e saldo 5, o total local passou a R$ 5.272,70 e permaneceu após recarga. A edição de preço também foi aceita no modo compartilhado. |
| [D3 — Gravação local](https://trello.com/c/O7ua8kv9) | `app.js`, `index.html`, `server.py` | A segunda aba recebeu aviso de conflito e preservou o saldo gravado pela primeira. Uma falha de gravação simulada preservou o saldo e o formulário preenchido. A nova tentativa gravou com sucesso. O servidor também rejeitou uma revisão antiga e a recarga mostrou o saldo atualizado. |
| [D4 — Histórico e exclusão](https://trello.com/c/WpxohIT0) | `app.js`, `index.html`, `styles.css`, `server.py` | A edição de saldo exigiu motivo e gerou ajuste de +4 com ID do produto. O histórico por ID continuou acessível após renomear o item. O diálogo informou nome e SKU e permitiu cancelar. Confirmar manteve o produto no catálogo conforme a política pendente. O filtro de registros legados precisou da correção abaixo. |
| [D5 — Busca e SKU](https://trello.com/c/1JXeBNm6) | `app.js`, `index.html` | As buscas por `  nOtEbOoK  ` e `inf-101` encontraram o item correto. Um segundo cadastro com `INF-101` foi aceito no teste. A regra de unicidade continua pendente de confirmação com o cliente. |

### Correção aplicada em D4

1. **Cartão e responsável** — [D4](https://trello.com/c/WpxohIT0), delima.
2. **Antes** — O filtro por produto omitia movimentos antigos sem `productId`. O registro “Venda balcão” do Mouse sem fio Pro aparecia em **Todos**, mas desaparecia ao selecionar o produto.
3. **Mudança** — Em [app.js](src/client/app.js), o filtro passou a oferecer **Mouse sem fio Pro (histórico legado)** e opções equivalentes para os demais nomes históricos sem ID. A mesma seleção vale para a tabela e para o CSV.
4. **Motivo** — O nome registrado permite consultar a movimentação sem atribuir um ID incerto ou reescrever o histórico gravado.
5. **Conferência** — O lançamento voltou a aparecer ao selecionar a opção legada no Chrome, nos modos local e compartilhado. No modo local a exportação filtrada também incluiu o lançamento.

A regressão incluiu inventário com ajuste de saldo, alerta de reposição, datas invertidas no filtro, conteúdo do CSV filtrado, restauração da demonstração, login de gestor e operador e criação, revisão e restauração de backup no servidor. Os cenários executados não geraram exceções JavaScript não tratadas.

**Pendências da entrega** — Confirmar com o cliente a política de exclusão de produtos (D4) e a unicidade de SKU (D5). O teste compartilhado foi feito em localhost. A validação entre computadores distintos continua pendente.

## 13. Implementação dos cartões priorizados — 27/11/2026

Os três cartões estão atribuídos a **delima** no Trello. Os testes usaram um Chrome de teste, contas fictícias e bancos temporários.

### Recuperação de dados locais corrompidos

- **Cartão** — [Dados locais corrompidos impedem até a restauração](https://trello.com/c/ewdrGx9f).
- **Antes** — O carregamento de dados inválidos caía na demonstração. A própria restauração ficava bloqueada pela falta de uma referência para conferir a gravação.
- **Mudança** — Em [app.js](src/client/app.js) e [index.html](index.html), a aplicação retém o conteúdo bruto, avisa da corrupção e exige confirmação em **Restaurar dados**. Com o bloqueio entre abas, verifica se o conteúdo mudou, guarda uma cópia na chave `stocklab.demo.v14.recovery` e só então grava a demonstração. Se a cópia não puder ser salva, o valor original permanece na chave principal.
- **Motivo** — Evitar que uma edição comum sobrescreva o conteúdo inválido e preservar uma cópia para inspeção.
- **Conferência** — Com JSON inválido, o Chrome mostrou o aviso e bloqueou uma movimentação. Cancelar a confirmação preservou o original intacto. Confirmar guardou o conteúdo bruto e reiniciou o estoque com saldo inicial de 7 unidades. A chave de recuperação guarda a cópia mais recente.

### Backup automático fora do banco principal

- **Cartão** — [Os backups automáticos ficam no mesmo banco do estoque](https://trello.com/c/QKu2XIcb).
- **Antes** — Perder o SQLite podia levar junto as cópias automáticas.
- **Mudança** — [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py) grava um arquivo JSON diário com a verificação de integridade já usada na restauração. O arquivo é concluído antes de aparecer com o nome final. As cópias internas continuam disponíveis na interface. O diretório externo é configurável por `--backup-dir` e, por padrão, fica na pasta ao lado do banco, com sufixo `.backups`. [LEIA-ME.txt](LEIA-ME.txt)
- **Motivo** — Permitir recuperar o estoque sem acesso ao SQLite original. A opção de diretório permite destinar os arquivos a outro volume.
- **Conferência** — O agendador gerou um JSON ao iniciar com estoque preenchido. O gestor abriu esse arquivo pela interface de um banco novo, revisou e restaurou a cópia. O estoque restaurado manteve saldo 2, preço R$ 100,00 e a última saída de 4 unidades. Foi verificada a primeira execução do agendador. A janela diária de 24 horas ainda não foi observada em tempo real.

### Modo compartilhado, HTTPS e tentativas de login

- **Cartão** — [O modo compartilhado ainda precisa de validação entre dois computadores](https://trello.com/c/34BHShHK).
- **Antes** — O servidor podia escutar na rede sem HTTPS e aceitava tentativas de login sem limite.
- **Mudança** — [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py) exige certificado e chave para servir fora de loopback e aplica um limite de cinco tentativas de login por minuto por IP. O contador vale para o processo em execução. O comando atualizado está em [LEIA-ME.txt](LEIA-ME.txt).
- **Motivo** — Proteger as credenciais em trânsito e reduzir a frequência de tentativas de login.
- **Conferência** — Duas sessões locais, uma de gestor e outra de operador, tentaram retirar 4 unidades em paralelo com saldo 6. Uma saída foi registrada e a outra recebeu conflito, preservando saldo 2. O operador recebeu HTTP 403 ao acessar backups. A queda de conexão simulada preservou o formulário e mostrou erro sem gravar a saída. A sexta tentativa de login recebeu HTTP 429. O servidor recusou a inicialização em `0.0.0.0` sem certificado e respondeu em HTTPS local com certificado de teste.
- **Pendente** — Repetir o cenário em dois computadores físicos na mesma rede, com certificado válido para o endereço do servidor e confiável nos dois clientes. A simulação em localhost já cobriu a concorrência e a queda de conexão no navegador.

A regressão repetiu D1–D5 e os cenários locais e compartilhados da seção 12. O cartão planejado sobre filtro de histórico sem ID já tem a correção documentada naquela seção.

## 14. Implementação dos cartões planejados — 27/11/2026

Os cinco cartões foram revisados com os critérios do Trello e das checklists. Responsável registrado nos cartões: **delima**. Os testes em Chrome usaram perfis, contas e bancos temporários.

### Gravação por operação, paginação e limites de backup

- **Cartão** — [O aplicativo envia o histórico inteiro a cada gravação](https://trello.com/c/k6RxZe4M).
- **Antes** — Uma alteração comum enviava o catálogo e o histórico completos. A consulta mostrava todas as linhas juntas e o limite de abertura de um backup era menor que o tamanho de algumas cópias.
- **Mudança** — Em [app.js](src/client/app.js) e [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py), o cliente envia a revisão e somente os campos da operação ao cadastrar, editar, movimentar ou confirmar contagem. O servidor aplica a alteração sobre a revisão conferida, registra saldo e histórico na mesma transação e atribui data e responsável. Consultas periódicas de uma revisão que continua atual recebem apenas a confirmação da revisão. O histórico mostra 25 linhas por página e o CSV inclui todo o resultado filtrado. A geração e a recuperação usam o limite portátil de 32 MiB menos 1 KiB, com espaço para o envelope HTTP. [index.html](index.html) · [styles.css](src/client/styles.css) · [LEIA-ME.txt](LEIA-ME.txt)
- **Motivo** — Reduzir o corpo das gravações, permitir a consulta de históricos maiores e garantir que arquivos gerados dentro do limite possam ser enviados para recuperação.
- **Conferência** — Inspecionei a edição de preço no Chrome e confirmei o envio apenas da operação e da revisão. Com 56 registros, as páginas exibiram 25, 25 e 6 linhas. A exportação manteve o filtro. Um backup automático de 9.501.372 bytes com 41.001 movimentações foi restaurado em outro SQLite. A API também foi conferida na fronteira de tamanho e rejeitou um arquivo acima do limite testado.

A paginação é feita na tela. O SQLite mantém o estoque em um documento JSON, e o navegador recebe o documento quando carrega ou aplica uma revisão nova.

### Aviso de conexão e revisão de conflitos

- **Cartão** — [A interface pode exibir dados antigos sem indicar perda de conexão](https://trello.com/c/p0H3zeVX).
- **Antes** — A consulta periódica podia falhar em segundo plano sem aviso. Um conflito orientava a recarregar a página e perder os campos já preenchidos.
- **Mudança** — [app.js](src/client/app.js), [index.html](index.html) e [styles.css](src/client/styles.css) mostram o estado da conexão e a última atualização do estoque compartilhado. O botão **Atualizar dados e revisar** mantém os valores editados, atualiza o saldo e preenche campos que o usuário ainda não alterou com os valores da nova revisão. Na contagem, uma confirmação desatualizada retorna à revisão do formulário.
- **Motivo** — Evitar decisões com saldo antigo e impedir que um campo intocado volte a gravar um valor anterior.
- **Conferência** — Simulei desconexão e retorno no Chrome. Em duas sessões, confirmei a preservação de quantidade e observação em uma saída, do nome editado no catálogo e da contagem com o motivo no inventário. Corrigi também o caso em que a validação de quantidade com saldo antigo barrava o envio antes do conflito HTTP. Agora a consulta periódica oferece a atualização também nesse cenário.

### Migração do estoque local para o compartilhado

- **Cartão** — [A passagem do modo local para o compartilhado não leva o estoque existente](https://trello.com/c/wc1s8PZg).
- **Antes** — O modo compartilhado começava com a demonstração. Faltava exportar os dados locais em um formato que pudesse ser restaurado pelo gestor.
- **Mudança** — Em [app.js](src/client/app.js) e [index.html](index.html), o catálogo local ganhou **Exportar estoque para migração**. O arquivo JSON inclui catálogo, movimentações e contagens com verificação de integridade. No modo compartilhado, o gestor revisa o arquivo em **Backups** e confirma a substituição. A recuperação existente guarda uma cópia do estado compartilhado anterior. A resposta da listagem de backups deixa intacta a prévia de um arquivo selecionado enquanto a lista carrega. [LEIA-ME.txt](LEIA-ME.txt)
- **Motivo** — Permitir a mudança de ambiente com conferência dos dados e sem substituir o estoque compartilhado por engano.
- **Conferência** — Exportei o estoque local no Chrome, revisei o arquivo no modo compartilhado e confirmei que cancelar mantinha o saldo anterior. Após confirmar, o banco recebeu saldo 21, preço R$ 150,00, 56 movimentações e a contagem anterior. Também simulei atraso na listagem de backups e conferi que a prévia importada permaneceu aberta.

### Movimentações antigas sem ID

- **Cartão** — [O filtro por produto omite movimentações antigas sem ID](https://trello.com/c/4NMkP2Uq).
- **Antes** — A correção da seção 12 já incluía opções pelo nome legado. Na tabela, ainda faltava indicar por que elas apareciam separadas.
- **Mudança** — [app.js](src/client/app.js) e [index.html](index.html) mostram um aviso no histórico e identificam cada linha sem ID como **Sem vínculo com o cadastro**. A opção pelo nome legado continua disponível no filtro e no CSV.
- **Motivo** — O nome antigo permite consultar o lançamento. O vínculo automático exige evidência adicional, pois um nome pode mudar ou ser reutilizado.
- **Conferência** — Filtrei a movimentação “Venda balcão” do Mouse sem fio Pro no Chrome, nos modos local e compartilhado. Validei a indicação de ausência de vínculo e a inclusão no CSV local.

### Aviso de exclusão e regra de SKU

- **Cartão** — [A exclusão permanece bloqueada, mas o usuário só descobre depois de confirmar](https://trello.com/c/Y2KBGgAJ).
- **Antes** — O botão de exclusão abria uma confirmação e só depois mostrava que a ação estava indisponível. A checklist também pedia a unicidade de SKU.
- **Mudança** — O catálogo exibe o motivo da indisponibilidade diretamente e deixa de oferecer uma ação que não pode ser executada. Para SKU, cadastros e alterações de código respeitam a unicidade no catálogo, ignorando caixa e espaços nas extremidades. Códigos repetidos já gravados podem continuar no estoque e ser corrigidos pela equipe. [app.js](src/client/app.js) · [index.html](index.html) · [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py)
- **Motivo** — Apresentar a restrição antes de uma tentativa e evitar novos códigos ambíguos, preservando registros anteriores para revisão.
- **Conferência** — No catálogo do Chrome, confirmei o aviso sem diálogo de exclusão. Tentei cadastrar um SKU repetido pelo formulário e pela API compartilhada com diferença de caixa e espaços. Os dois caminhos recusaram a duplicidade.

A regressão repetiu D1–D5, recuperação local corrompida, backups automáticos, permissões, concorrência e o limite de login em localhost. Permanecem pendentes a definição com a equipe sobre exclusão ou desativação de produtos com histórico e a validação do modo compartilhado entre dois computadores físicos.

## 15. Estado ativo ou inativo do produto — 27/11/2026

- **Origem** — Evolução do [cartão sobre a exclusão de produtos](https://trello.com/c/Y2KBGgAJ), atribuído a **delima**. Antes, o catálogo apenas informava que a exclusão estava indisponível.
- **Mudança** — **Produtos → Editar → Estado** permite selecionar **Ativo** ou **Inativo**. O catálogo mantém o produto visível, oferece filtro por estado e exporta a coluna **Estado** no CSV. A edição é local no navegador ou restrita ao gestor no modo compartilhado. [index.html](index.html) · [app.js](src/client/app.js) · [styles.css](src/client/styles.css) · [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py)
- **Motivo** — Retirar um item de circulação de forma reversível, preservando o saldo, o SKU e o vínculo com os lançamentos anteriores.

| Área | Efeito da inativação |
| --- | --- |
| Produtos | Mostra o selo **Inativo** e mantém o cadastro editável. Para alterar a quantidade, é preciso reativar o item. Produtos novos e registros antigos sem estado são tratados como ativos. O SKU continua reservado pelo cadastro. |
| Movimentações e inventário | O produto deixa de aparecer nos seletores de novas entradas, saídas e contagens. O servidor também recusa essas operações com um item inativo. Se a mudança acontecer enquanto outra aba está preenchendo um formulário, a revisão impede a gravação antiga e a atualização pede que o operador escolha um produto ativo. |
| Visão geral | O item sai dos alertas de reposição. A quantidade e o valor continuam nos totais físicos, pois as unidades seguem registradas no estoque. |
| Histórico | O ID, o saldo e as movimentações e contagens anteriores são preservados. Alterar só o estado não gera ajuste de estoque. O filtro histórico continua acessível. |
| Backups e migração | O estado é incluído no JSON e mostrado na prévia do backup. Cópias antigas sem estado continuam compatíveis. Reativar devolve o produto aos seletores e às regras de reposição. |

**Conferência** — No Chrome, foram testados inativação, ajuste de quantidade bloqueado, filtro e CSV por estado, totais físicos preservados, seletores de movimentação e inventário, histórico e reativação após recarga. No modo compartilhado, foram verificados alertas, bloqueio direto pela API, conflito em uma saída aberta em outra aba e a preservação do estado na restauração de backup. A regressão foi executada pelo arquivo local e pelo servidor em localhost, com dados e bancos temporários.

**Ajuste durante o teste** — Em [app.js](src/client/app.js), a listagem de backups ignora uma resposta antiga quando outra consulta mais recente já foi iniciada. Isso evita que o catálogo de cópias volte a uma versão anterior durante a revisão do estado do produto. A verificação direta do servidor também confirmou que o operador não pode inativar produtos e que uma edição por cliente antigo, que omite o campo de estado, preserva o valor já salvo.

## 16. Unicidade do SKU aprovada — 27/11/2026

A equipe confirmou a regra de D5. Cada SKU identifica um único produto em todo o catálogo, incluindo os inativos. No cadastro e na edição, a comparação ignora maiúsculas, minúsculas e espaços nas extremidades. O SKU permanece reservado ao inativar o produto. Cadastros legados com códigos repetidos ficam disponíveis para correção, preservando o histórico.

A validação existente no navegador e no servidor já cobria a regra aprovada. O formulário ganhou uma instrução junto ao campo **Código (SKU)** indicando que o código deve ser único entre ativos e inativos. [index.html](index.html) · [app.js](src/client/app.js) · [server.py](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/server.py)

A conferência no Chrome e na regra do servidor verificou a recusa de cadastro e de edição com o SKU de outro produto inativo, mesmo com variações de caixa e espaços, e a aceitação de um código livre. O teste do servidor verificou também a edição mantendo o próprio código.

## Aula 4 — D17.1 · Tema claro e escuro

**Equipe:** StockLab · Felipe Lima Santos · 30/11/2026

**Demanda:** D17.1 — Implementar modo Dark (tema claro/escuro), prioridade de execução 1 na D17, lista Planejado.

**Objetivo:** oferecer escolha de tema no cabeçalho e no login, com preferência persistida por navegador.

**Referência:** [Protótipo StockLab no Figma](https://www.figma.com/design/M2IPAC8CPCrBMuALDtfrmm/StockLab?node-id=25-102) e [quadro StockLab](https://trello.com/b/hODJF9i5/stocklab).

### Antes

O painel oferecia apenas o tema claro e não tinha seletor de tema. A captura foi feita no Chrome a partir da cópia de trabalho preservada antes da edição, com os dados de demonstração.

![Antes — painel original em tema claro, sem seletor](docs/evidencias/d17-1-antes.png)

### Depois

O seletor **Sistema / Claro / Escuro** está disponível no cabeçalho e no login do modo compartilhado. O painel abaixo mostra o tema escuro com os mesmos dados de demonstração.

![Depois — painel em tema escuro com seletor no cabeçalho](docs/evidencias/d17-1-depois.png)

![Depois — catálogo e busca em viewport mobile de 390 px](docs/evidencias/d17-1-depois-mobile.png)

![Depois — login do modo compartilhado em tema escuro](docs/evidencias/d17-1-depois-login.png)

### Alterações e resultado

- `index.html` inclui os dois seletores e declara o suporte aos esquemas de cores.
- `styles.css` aplica cores de superfície, conteúdo, estados e foco a painéis, tabelas, formulários e diálogos. O modo Sistema acompanha a preferência de cor do navegador.
- `app.js` sincroniza os seletores e guarda a escolha na chave `stocklab.theme`, separada dos registros de estoque.

**Resultado:** implementação disponível para demonstração. No Chrome, as três opções funcionaram e a escolha Escuro foi mantida após a recarga. A busca local por `INF-101` retornou o Notebook Slim 14 e o modal de edição abriu com superfície escura. Em viewport de 390 × 844 px, o catálogo não provocou rolagem horizontal da página. No modo compartilhado, o tema escolhido no login foi mantido após entrar como gestor com uma conta e um banco descartáveis.

**Próxima ação:** Felipe Lima Santos deve concluir a verificação de contraste WCAG AA tela a tela, incluindo estados de foco e mensagens, e confirmar o status no Trello antes de encerrar a demanda. D15, D17.2, D17.3 e o cartão de verificações de regressão seguem pendentes nesta rodada.

### Refinamento da D17.1 — transição entre temas

**Antes.** Ao escolher Escuro, o painel assumia imediatamente a cor final. O Chrome não registrou animação durante a troca.

![Antes — primeiro quadro após a seleção, já em tema escuro](docs/evidencias/d17-1-transicao-antes.png)

**Depois.** A troca no seletor faz uma transição de 320 ms entre os dois temas, sem mover os elementos da tela. A captura seguinte registra um quadro intermediário da troca de Claro para Escuro.

![Depois — quadro intermediário da transição de tema](docs/evidencias/d17-1-transicao-depois.png)

**Validação.** No Chrome, conferimos a duração da animação, a seleção final após trocas rápidas, a persistência após recarga e a aplicação imediata com movimento reduzido. Em navegadores sem suporte à API View Transitions, a troca continua instantânea.

## Aula 4 — D17.3 · Fundo animado do StockLab

**Equipe:** StockLab · Felipe Lima Santos · 30/11/2026.

**Demanda:** D17.3 — Criar fundo animado com identidade do StockLab, prioridade de execução 3 na D17. O objetivo é levar o degradê azul e roxo, o símbolo S. e as formas discretas do protótipo para o login e o painel.

### Antes

O login tinha um formulário centralizado sobre um fundo estático. O painel usava a superfície do tema, sem a textura decorativa. As duas capturas foram feitas no Chrome com a cópia preservada antes da edição.

![Antes — login com fundo estático](docs/evidencias/d17-3-antes-login.png)

![Antes — painel sem textura](docs/evidencias/d17-3-antes-painel.png)

### Depois

O login ganhou um painel institucional com degradê e formas flutuantes. No celular, a composição fica acima do formulário e usa os elementos da variante mobile do Figma. No painel, a textura tem menor destaque para preservar a leitura dos dados.

![Depois — login com fundo institucional](docs/evidencias/d17-3-depois-login.png)

![Depois — login em tema escuro com viewport de 390 px](docs/evidencias/d17-3-depois-mobile.png)

![Depois — painel com textura discreta](docs/evidencias/d17-3-depois-painel.png)

### Alterações e resultado

- `index.html` inclui as camadas decorativas do login e do painel. `styles.css` posiciona as formas atrás do conteúdo e anima apenas o deslocamento. Com movimento reduzido, as formas ficam estáticas.
- `assets/wallpaper/` guarda os SVGs do Figma. `server.py` inclui esses arquivos nas rotas estáticas do modo compartilhado.
- O Figma forneceu a composição e os SVGs. Como os componentes consultados não continham keyframes, foi definido um deslocamento alternado de 18 segundos em CSS.

**Validação:** no Chrome, foi conferida uma posição intermediária da animação, a versão estática com movimento reduzido, o tema claro, o tema escuro e a ausência de rolagem horizontal no login a 390 px. O login de teste no modo compartilhado abriu o painel com oito produtos. A busca por `INF-101` encontrou o Notebook Slim 14 e o modal de edição abriu. A textura também foi verificada no modo local.

**Próxima ação:** Felipe Lima Santos pode medir o desempenho em um celular físico. A aplicação do fundo ao cadastro depende da disponibilização dessa tela pela D16.

[Wallpaper institucional no Figma](https://www.figma.com/design/M2IPAC8CPCrBMuALDtfrmm/StockLab?node-id=35-176)

## Aula 4 — Cartão #54 · Verificações de regressão

O primeiro cartão da lista **Planejado** pede verificações reproduzíveis para baixa de estoque, edição de preço, concorrência e restauração de backup. A suíte integra a rotina de manutenção do StockLab. [Cartão #54 no Trello](https://trello.com/c/fsf2jgXR)

Na raiz do repositório, execute o comando com Python 3.10 ou superior. A suíte usa apenas a biblioteca padrão. Cada cenário cria contas fictícias e um banco SQLite temporário, removido ao final.

```bash
python3 -B -m unittest discover -s tests -v
```

Em 30/11/2026, os quatro cenários passaram no Python 3.13.14.

| Cenário | Resultado verificado |
| --- | --- |
| Baixa de estoque | Com saldo 7, a saída de 8 foi recusada e preservou todos os dados. A saída de 2 feita pelo operador deixou saldo 5 e registrou quantidade, produto e responsável no histórico. |
| Edição de preço | O preço passou de 10,50 a 24,75. Uma nova consulta confirmou o preço gravado, com saldo e histórico preservados. |
| Concorrência | Duas sessões enviaram saídas em paralelo a partir da mesma revisão. Uma recebeu HTTP 200 e a outra HTTP 409. O banco ficou com uma única baixa e um único lançamento. |
| Restauração de backup | A cópia foi revisada e uma tentativa de restaurar com revisão antiga recebeu HTTP 409. A restauração com revisão atual recuperou saldo e histórico e criou uma cópia do estado imediatamente anterior. |

As requisições passam pelo manipulador HTTP do servidor e usam conexões SQLite reais. O transporte em memória permite executar a suíte em ambientes que restringem sockets. A conferência de interface, do modo local do navegador, do indicador de valor em estoque, de HTTPS, do ciclo de backup automático e do uso em dois computadores físicos fica fora desta execução. [Verificações automatizadas](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/tests/test_regressao.py)

## Aula 4 — D15 · Responsividade e acessibilidade

A D15 cobre navegação por teclado, foco visível, filtros do histórico, inventário e revisão de backups em telas pequenas. [Cartão #53 no Trello](https://trello.com/c/zsHYHFty)

No desktop, agora é possível pular o menu com o primeiro Tab. Ao ativar uma seção, o foco vai para o título, e o menu identifica a seção atual. No celular, o menu fica em duas colunas, os filtros do histórico ocupam a largura disponível e as tabelas podem ser percorridas horizontalmente dentro do próprio painel.

| Tela | Antes | Depois |
| --- | --- | --- |
| Desktop, 1366 × 900 | [Histórico no desktop](docs/evidencias/d15-antes-desktop.png) | [Histórico no desktop com foco no filtro](docs/evidencias/d15-depois-desktop.png) |
| Celular, 390 × 844 | [Menu com rolagem lateral e filtros estreitos](docs/evidencias/d15-antes-mobile.png) | [Menu em duas colunas e filtros em largura total](docs/evidencias/d15-depois-mobile.png) |

### Operações conferidas no Chrome

- **Histórico.** O filtro de operação selecionado pelo teclado exibiu somente saídas. O intervalo invertido marcou ambos os campos como inválidos e exibiu a mensagem associada. No celular, a seta direita deslocou a tabela com foco sem rolagem horizontal da página.
- **Inventário.** Em 320 × 640, Escape fechou o formulário e devolveu o foco a **Conferir inventário**. A revisão abriu com foco em **Cancelar**. Após confirmar com o teclado, o foco voltou ao botão de origem. O histórico registrou a contagem 6 para o Notebook Slim 14, cujo saldo anterior era 7. [Revisão da contagem](docs/evidencias/d15-inventario-mobile.png)
- **Backups.** No modo compartilhado, em 390 × 844, uma conta gestora criou e revisou uma cópia em um SQLite temporário. O foco passou para **Revisão da cópia**, e a lista de oito produtos pôde ser aberta pelo teclado. [Revisão do backup](docs/evidencias/d15-backup-mobile.png)

A validação usou o Chrome com tamanhos de tela emulados. Leitores de tela, celulares físicos e a auditoria completa de contraste ficam fora desta conferência.

## Aula 4 — D17.2 · Visualização dos produtos

O catálogo mantém a tabela como visualização padrão e oferece uma grade de cards. Os dois modos usam os mesmos dados, filtros e ordem de cadastro. A escolha fica salva no navegador. O catálogo atual exibe todos os resultados filtrados, e a paginação do histórico geral continua disponível. [Cartão #64 no Trello](https://trello.com/c/1sJWM9vL) · [Tabela de referência no Figma](https://www.figma.com/design/M2IPAC8CPCrBMuALDtfrmm/StockLab?node-id=3-92)

| Evidência | O que mostra |
| --- | --- |
| [Tabela antes](docs/evidencias/d17-2-antes-tabela.png) · [Tabela depois](docs/evidencias/d17-2-depois-tabela.png) | Seletor de visualização e acesso aos detalhes na tabela operacional. |
| [Cards no desktop](docs/evidencias/d17-2-depois-cards.png) · [Cards no celular](docs/evidencias/d17-2-depois-mobile.png) | Nome, SKU, categoria, preço, saldo, mínimo e situação em 1366 × 900 e 390 × 844. |
| [Detalhes após uma saída](docs/evidencias/d17-2-depois-detalhes.png) · [Detalhes de produto inativo](docs/evidencias/d17-2-depois-inativo-mobile.png) · [Detalhes para operador](docs/evidencias/d17-2-depois-operador.png) | Histórico vinculado, registros legados por nome e ações disponíveis conforme o perfil e a situação do produto. |

### Validação no Chrome

- A busca por SKU com espaços, a categoria Acessórios e o filtro de reposição permaneceram ativos durante a alternância. A ordem dos oito produtos e os dados do item filtrado coincidiram nos dois modos. Após recarregar, Cards continuou selecionado.
- A abertura dos detalhes pelo teclado, o fechamento com Escape e o retorno do foco ao botão de origem funcionaram. Em 390 px, a grade e os detalhes não provocaram rolagem horizontal da página.
- Nos detalhes de Mouse sem fio Pro, a saída de uma unidade baixou o saldo de 3 para 2 e apareceu no histórico vinculado. O registro antigo “Venda balcão” permaneceu na seção de registros sem vínculo confirmado. Após inativar o produto, o histórico continuou visível e a ação de movimentação ficou indisponível.
- No modo compartilhado, com contas e SQLite temporários, o gestor teve acesso à edição e à movimentação. O operador pôde registrar uma entrada pelo detalhe do Notebook Slim 14, levando o saldo de 7 para 8, e não recebeu ação de edição. Os quatro testes de regressão da API também passaram.

A grade e os detalhes usam os componentes visuais do StockLab, pois o protótipo consultado apresenta a tabela. A conferência de navegador foi feita no Chrome com viewport móvel emulada.

## Aula 4 — D16 · Login, cadastro e rotas privadas

O modo compartilhado usa `/login` e `/cadastro` para entrada e criação de conta. `/estoque` exige sessão válida e `/backups` exige perfil gestor. O servidor aplica os mesmos controles nas APIs. A abertura de `index.html` continua disponível como demonstração local, sem autenticação. [Cartão #62 no Trello](https://trello.com/c/duT4bZX8) · [Instruções de uso](LEIA-ME.txt)

O gestor gera um código em **Sobre o sistema → Convidar operador**, para um nome de usuário específico. Foi adotada validade de 24 horas e a emissão de um novo convite para o mesmo nome substitui o anterior. A criação da conta e o consumo do convite ocorrem na mesma transação SQLite. O cadastro sempre gera perfil operador. O banco armazena o resumo criptográfico do convite e a senha derivada com scrypt e salt. O formulário de cadastro usa o fundo institucional e o seletor de tema do login.

| Evidência no Chrome | Conferência |
| --- | --- |
| [Login em desktop](docs/evidencias/d16-login-desktop.png) | Senha incorreta rejeitada, login válido encaminhado ao estoque e acesso de gestor a Backups. |
| [Emissão de convite](docs/evidencias/d16-convite-gestor.png) | Gestor acessou o formulário pelo teclado e emitiu o convite para uma conta fictícia. A captura foi feita antes da geração do código. |
| [Cadastro em 390 px](docs/evidencias/d16-cadastro-mobile.png) · [Confirmação](docs/evidencias/d16-confirmacao-mobile.png) | Senhas diferentes rejeitadas; cadastro válido retornou ao login, com foco no campo de senha. A conta criada entrou como operadora. |

A suíte automatizada verificou nome duplicado, código incompatível com o nome, convite substituído, reutilizado ou expirado, sessão expirada e encerrada, acesso direto sem sessão e bloqueio de Backups e da emissão de convites para operadores. Os sete testes passaram em SQLite temporário. A conferência no Chrome usou HTTP em localhost. A verificação entre máquinas com certificado confiável pertence ao cartão #51.

```bash
python3 -B -m unittest discover -s tests -v
```

O cabeçalho da demonstração local oferece **Entrar no modo compartilhado**, que abre o login no endereço padrão do servidor (`http://127.0.0.1:8000/login`). Após autenticar no modo compartilhado, o cabeçalho exibe **Sair**. O Chrome confirmou as duas situações, incluindo a abertura por arquivo local em 390 px. [Acesso no cabeçalho da demonstração](docs/evidencias/d16-acesso-demonstracao-mobile.png)

O login, o cadastro por convite e o comando `usuario` aceitam senhas preenchidas sem limites específicos de quantidade de caracteres. A confirmação continua obrigatória ao criar uma conta. A suíte verificou cadastro e login com senhas de 1 e 300 caracteres, além da recusa da senha vazia.

## Cartão #52 · Ciclo diário do backup automático

Em 30/11/2026, dois servidores StockLab de teste usaram bancos SQLite separados e uma pasta de arquivos externos temporária. A primeira cópia automática saiu às 21h39min18s. Após registrar uma saída de duas unidades, foi ajustada a idade da primeira cópia de teste para aproximá-la de 24 horas. Na próxima rodada programada, às 21h40min18s, o agendador criou a segunda cópia tanto em JSON externo quanto em SQLite. [Cartão #52 no Trello](https://trello.com/c/hHrpzBmn) · [Log do ensaio](docs/evidencias/card-52-backup-diario-simulado.txt)

O SHA-256 do conteúdo do JSON coincidiu com o valor no arquivo. A prévia e a restauração pela API em um segundo banco vazio recuperaram o saldo 5, o preço de R$ 100,00 e a saída de duas unidades. A aplicação executada no ensaio usou o intervalo original de 24 horas.

O teste automatizado exercita uma rodada do agendador em 23h59min59s e outra em 24h exatas, com relógio controlado. A primeira preservou as cópias existentes e a segunda criou as novas, tanto em arquivo quanto no SQLite. A suíte completa passou com nove testes. [Teste do agendador](https://github.com/NotFelBro/StockLab/blob/da2fe1c1652a25e68104b91ec0a2e7c380262b25/tests/test_backup_diario.py)

```bash
python3 -B -m unittest discover -s tests -v
```

Uma execução separada foi iniciada em 30/11/2026 com o relógio e as datas originais. A confirmação da segunda cópia após 24 horas reais ainda está pendente. O processo grava `docs/evidencias/card-52-backup-diario-tempo-real.txt` após verificar a criação e a restauração.

## Cartão #51 · Estoque compartilhado em dois computadores

Em 30/11/2026, o ensaio em localhost usou dois contextos isolados do Chrome, uma conta gestora, uma operadora e um banco SQLite descartável. O servidor foi iniciado com TLS e um certificado temporário de teste para `127.0.0.1`. O curl verificou cadeia, endereço e resposta HTTPS. O Chrome aceitou somente a chave pública específica do certificado de teste por meio da configuração do ensaio. [Cartão #51 no Trello](https://trello.com/c/q1OZAZlP)

| Cenário | Resultado em localhost |
| --- | --- |
| Permissões | Gestor recebeu acesso a Backups. Operador recebeu HTTP 403 para a mesma API. |
| Saídas simultâneas | Os dois contextos tentaram retirar 4 unidades com saldo 7. Uma saída foi gravada, a outra recebeu conflito e manteve quantidade e observação. Os dois clientes consultaram saldo 3, com um único lançamento. [Saída gravada](docs/evidencias/card-51-saida-gravada-https.png) · [Conflito](docs/evidencias/card-51-conflito-https.png) |
| Desconexão e retorno | Com a rede do operador desativada pelo Chrome, o envio falhou, o formulário permaneceu preenchido e o gestor continuou consultando saldo 3. Após reconectar, o operador reenviou a saída de uma unidade. Ambos consultaram saldo 2 e dois lançamentos. [Sem conexão](docs/evidencias/card-51-operador-sem-conexao.png) · [Após reconectar](docs/evidencias/card-51-operador-reconectado.png) |

### Conferência pendente em dois computadores físicos

1. Em uma rede local, escolha o computador que vai servir o StockLab. Use banco exclusivo de teste e crie nele contas diferentes de gestor e operador. Use um certificado cujo nome ou IP alternativo corresponda ao endereço que os dois clientes vão abrir, com a cadeia confiável nos dois navegadores. Confirme que o login abre por HTTPS sem aviso de certificado.
2. No computador servidor, execute o comando abaixo a partir da raiz do repositório. Substitua o caminho do banco, o IP e os caminhos do certificado e da chave pelos valores da sessão de teste. O diretório padrão de cópias automáticas acompanha o caminho desse banco.

   ```bash
   python3 server.py --db /caminho/temporario/stocklab-teste.sqlite3 servir \
     --host IP_DO_SERVIDOR --cert /caminho/certificado.pem --key /caminho/chave.pem
   ```

3. Entre como gestor no primeiro computador e como operador no segundo. Confirme o saldo inicial de 7 no Notebook Slim 14. Deixe prontas duas saídas de 4 unidades para o mesmo produto, com observações distintas. Confirme as duas em sequência imediata. Registre o conflito, o formulário preservado, o único lançamento e o saldo 3 nas duas máquinas.
4. Após ambos consultarem saldo 3, prepare uma saída de 1 unidade no operador e desconecte apenas esse computador. Tente enviar, registre a falha e confirme com o gestor que o saldo permanece 3. Reconecte o operador, confira se o formulário preservou os valores, reenvie e confirme saldo 2 e dois lançamentos em ambas as máquinas.
5. Registre horário, identificação dos dois dispositivos, perfis, endereço HTTPS e capturas. As evidências devem mostrar o aviso de conflito, o formulário preservado e os saldos antes e depois, sem exibir senhas ou chaves.

A execução física continua pendente. O ensaio local utilizou uma única máquina e uma desconexão controlada pelo navegador.

## D14 · Relatório de reposição

O menu **Reposição** e o atalho **Ver relatório** da visão geral mostram os produtos ativos com saldo inferior ao mínimo. A tabela apresenta nome, SKU, categoria, saldo, mínimo e quantidade a repor, calculada pela diferença entre mínimo e saldo. O filtro de categoria aplica a mesma seleção à tabela e à exportação. [Cartão D14 no Trello](https://trello.com/c/peuTK9sc)

- [Visão geral antes da D14](docs/evidencias/d14-antes-alertas.png)
- [Relatório completo no desktop](docs/evidencias/d14-depois-relatorio.png)
- [Filtro por categoria em 390 px](docs/evidencias/d14-depois-filtro-mobile.png)
- [CSV exportado com o filtro Acessórios](docs/evidencias/d14-reposicao-filtrada.csv)

No Chrome, a lista completa apresentou os mesmos quatro itens da visão geral e do filtro **Precisam de reposição** do catálogo. Em Acessórios, a tabela e o CSV mostraram Mouse sem fio Pro, com saldo 3, mínimo 5 e reposição de 2. Após inativar o produto, o filtro ficou vazio e a exportação foi desabilitada. O Notebook Slim 14 ficou fora com saldo 5 e entrou após baixar para 4. A tela de 390 px exibiu as cinco colunas sem rolagem horizontal. O acesso e a disponibilidade de exportação também foram conferidos como operador no modo compartilhado, com SQLite temporário.

## D11 · Gerenciamento de usuários

No modo compartilhado, **Usuários** lista nome, perfil e estado da conta. O gestor pode convidar um operador pela própria tela, atualizar a lista e inativar ou reativar operadores com confirmação. A criação pelo painel usa o convite individual da D16. A gestão de estado pelo painel é restrita a operadores, e o provisionamento de gestores continua no terminal do servidor. [Cartão D11 no Trello](https://trello.com/c/5Ls18emV)

O SQLite acrescenta o estado ativo às contas existentes. A migração preserva nome, perfil, salt e hash. Inativar um operador revoga suas sessões e impede novos logins. Reativar permite novo login com a senha existente. A listagem da API entrega somente nome, perfil e estado.

| Evidência | Resultado no Chrome |
| --- | --- |
| [Lista do gestor](docs/evidencias/d11-lista-gestor.png) · [Lista em 390 px](docs/evidencias/d11-lista-gestor-mobile.png) | A lista exibiu gestor e operadores e atualizou após o cadastro da conta convidada. |
| [Convite pelo painel](docs/evidencias/d11-convite.png) | Uma conta operadora fictícia foi criada com o convite do gestor. A captura antecede a geração do código. |
| [Confirmação](docs/evidencias/d11-confirmacao-inativar.png) · [Conta inativa](docs/evidencias/d11-conta-inativa.png) · [Sessão encerrada](docs/evidencias/d11-sessao-encerrada.png) | A inativação encerrou a sessão aberta. O login retornou a funcionar após reativação. |
| [Menu de operador](docs/evidencias/d11-menu-operador-mobile.png) | O operador recebeu HTTP 403 na API e foi redirecionado ao estoque ao abrir a página de usuários. |

Os 11 testes automatizados passaram. Eles cobriram a migração de uma tabela antiga, a revogação de duas sessões da mesma conta e as restrições de perfil. A verificação no Chrome usou HTTP local e um banco descartável.

## D12 · Auditoria de operações administrativas

O gestor consulta **Auditoria** no menu lateral do modo compartilhado. A lista mostra data e hora, responsável, operação, item e alteração. Os registros aparecem do mais recente ao mais antigo, com 25 eventos por página. [Cartão D12 no Trello](https://trello.com/c/NPJLX8Il)

A trilha cobre mudanças de preço e estado de produtos, criação manual e restauração de backups, emissão de convites, conclusão de cadastro, provisionamento no terminal e mudança de estado de operadores. Para cada operação confirmada, o evento é gravado na mesma transação SQLite. Os eventos ficam fora do documento de estoque, o que preserva a trilha ao restaurar uma cópia. Senhas, códigos de convite, cookies e conteúdo de backups ficam fora do registro. A coleta começa com a instalação desta versão e abrange operações administrativas confirmadas após esse momento.

- [Auditoria antes das operações](docs/evidencias/d12-antes-de-operacoes.png)
- [Histórico após alterar produto, restaurar backup e mudar o estado da conta](docs/evidencias/d12-historico-gestor.png)
- [Consulta a 390 px com rolagem da tabela pelo teclado](docs/evidencias/d12-historico-mobile.png)

O Chrome confirmou a consulta pelo gestor e o bloqueio do operador. Os 13 testes automatizados passaram e verificaram preservação após restauração, paginação sem duplicatas, ausência de credenciais e exclusão de tentativas recusadas ou mudanças sem efeito. As verificações usaram um banco temporário.

## D4 — Política de retirada de produtos de circulação

A regra em vigor no StockLab é a inativação reversível. O gestor pode inativar e reativar um produto no modo compartilhado. A demonstração local permite a mesma operação sem conta. A aplicação não oferece exclusão física de produtos.

O ID, o SKU, o saldo físico e o histórico são preservados. Produtos inativos continuam consultáveis por filtro e com histórico acessível. Saem dos seletores de movimentação e contagem e dos alertas de reposição. O SKU continua reservado, inclusive durante a inatividade. No modo compartilhado, a alteração de estado é registrada na auditoria.

A política foi aprovada pelo responsável em 1º de dezembro de 2026. A retirada de circulação será feita por inativação reversível. Qualquer proposta de expurgo exige aprovação específica e avaliação das referências, do histórico e dos backups.

[Cartão de formalização no Trello](https://trello.com/c/Y2WXtCDk)

## D17.5 — Acessibilidade visual e desempenho

O catálogo filtrado em cards foi verificado no Chrome a 1440 × 900 e 390 × 844, nos temas claro e escuro. A borda do campo de busca passou de 1,67:1 para 3,55:1 no tema claro e de 3,11:1 para 4,32:1 no escuro, acima do limiar de 3:1 para identificar o controle. O texto principal mediu 14,74:1 e 16,27:1, respectivamente, e o botão primário mediu 5,26:1 nos dois temas.

Em ambos os tamanhos, a busca retornou um card, o foco visível mediu 2 px, Tab avançou ao filtro de categoria e Escape fechou o formulário de movimentação. O fundo ficou estático com a preferência de movimento reduzido e a página não teve rolagem horizontal. Na amostra depois do ajuste, o Chrome registrou entre 1,7 e 2,4 ms de layout e entre 3,6 e 5,9 ms de script por navegação e interação medida. Esses valores descrevem apenas a execução local com oito produtos.

[Desktop antes](docs/evidencias/d17-5-antes-desktop.png) · [Desktop depois](docs/evidencias/d17-5-depois-desktop.png) · [Mobile antes](docs/evidencias/d17-5-antes-mobile.png) · [Mobile depois](docs/evidencias/d17-5-depois-mobile.png)

No modo compartilhado, uma entrada com a observação “Evidência D17” foi salva em um banco temporário e exibida no histórico.

## Meu perfil

Gestores e operadores podem abrir **Meu perfil**, consultar o usuário e o cargo e editar o nome de exibição e o e-mail. Os campos editáveis pertencem à conta da sessão autenticada. O identificador de login e o cargo são atribuídos pelo servidor e preservam os vínculos existentes com histórico e permissões.

A conferência no Chrome salvou e reabriu o perfil com os dados persistidos. O teste de regressão cobre acesso sem sessão, isolamento entre contas, e-mail inválido e rejeição de campos de cargo ou identidade no envio.

## D17.4 — Animações e estados visuais

Os controles, modais, mudanças de área e avisos usam transições de 200 ms. A mudança de tema usa 240 ms. O menu móvel pode ser recolhido e reaberto, com seu estado indicado por `aria-expanded`. Os formulários de produto e movimentação mostram o estado de gravação no botão e bloqueiam reenvios simultâneos. O sucesso tem mensagem de confirmação e a falha de validação fica no formulário.

No Chrome, foram conferidos abertura e recolhimento do menu a 390 px, transição de 200 ms no tema escuro, ausência de animação com movimento reduzido, erro ao tentar uma saída maior que o saldo e entrada válida registrada no histórico com mensagem de sucesso.

## Protótipo sincronizado e fluxogramas editáveis

A página **StockLab 1.5 · Aplicação atual** reúne 32 frames editáveis e 189 controles conectados. As referências foram capturadas do StockLab em execução com dados de teste. Há pontos de entrada para gestor, operador, autenticação móvel e estados de erro. A navegação do protótipo representa os fluxos da interface; a autenticação e as gravações reais foram verificadas no aplicativo.

Os fluxogramas cobrem D1–D10 em páginas próprias e incluem contas e sessão, auditoria, migração SQLite, perfil e apresentação. O arquivo Draw.io também documenta as diferenças entre a demonstração local e o ambiente compartilhado.

[Protótipo atualizado no Figma](https://www.figma.com/design/M2IPAC8CPCrBMuALDtfrmm/StockLab?node-id=38-339) · [Fluxogramas editáveis](docs/modelos/Fluxogramas_StockLab.drawio)

## Cadastro aberto no modo compartilhado

O cadastro atual usa nome, Gmail e senha, e cria uma conta de operador. O nome cadastrado funciona como usuário, e o Gmail também pode ser usado no login com a senha do StockLab. Contas legadas continuam acessíveis pelo nome de usuário. O cadastro valida o formato do Gmail sem confirmar a titularidade do endereço. A trilha de auditoria mantém os eventos de cadastro e os registros históricos de convites emitidos quando o fluxo anterior estava em vigor.

## Aprovação do acesso ao estoque

Novas contas cadastradas pelo site aguardam aprovação após o primeiro login. O formulário tem os campos **Gmail ou usuário** e **Senha**. Após a autenticação, a tela de acesso ao estoque registra a solicitação, e o gestor confere a referência e confirma o acesso em **Usuários**. A tela de espera consulta a aprovação e abre o estoque quando ela chega. A conta segue com o perfil de operador. Contas anteriores mantêm seu acesso. Esse fluxo substitui o código de promoção a gestor.

## Validação complementar do acesso compartilhado

As rotas `/login/` e `/cadastro/` redirecionam para as URLs sem barra final. O modo compartilhado usa o servidor Python na porta 8000. Na ocorrência de conexão recusada, a inicialização do servidor restabeleceu o acesso e ambas as páginas responderam com HTTP 200. A restauração de páginas pelo histórico solicita nova validação da sessão.

A lista **Usuários** agrupa a referência e **Confirmar acesso**. A ação **Inativar** fica separada. Em telas estreitas, os dados aparecem acima das ações. Uma amostra com dados fictícios no Chrome confirmou o layout em 360 e 1.000 px sem rolagem horizontal. O teste de regressão verificou que o estoque fica bloqueado até a aprovação e que a conta liberada mantém o perfil de operador.

No banco de desenvolvimento, foram excluídas cinco contas e verificada a remoção dos perfis, sessões e solicitações. Depois foi provisionada uma conta de gestor com acesso verificado à área **Usuários**. A troca de senha encerrou as sessões anteriores.

## Papel de parede e indicador de conexão

O painel, o login e o cadastro usam o [papel de parede em WebP](assets/wallpaper/painel-logistico.webp), com 32.850 bytes e resolução de 1672 × 941 px. A compressão reduziu em 97,4% o tamanho em relação ao PNG original. A animação alterna deslocamento e zoom a cada 7,84 segundos por direção. Com movimento reduzido, o fundo fica estático.

O cartão **Conexão com o StockLab** consulta o servidor a cada cinco segundos na autenticação e exibe o estado da conexão. A rota pública `/api/health` respondeu com HTTP 200 e `{"status":"online"}`. Os 17 testes automatizados passaram. As capturas mostram a tela de login servida pelo StockLab. As transições para indisponibilidade e perda de conexão ainda precisam de validação no navegador.

- [Login no Chrome a 1440 × 900](docs/evidencias/login-conexao-desktop.png)
- [Login no Chrome a 390 × 844](docs/evidencias/login-conexao-mobile.png)
- [Cartão do requisito no Trello](https://trello.com/c/uStwQUg1)

## Segurança e privacidade do modo compartilhado

A API já restringia o estoque a sessões autorizadas e reservava a administração de usuários, a auditoria e os backups ao gestor. As senhas usam scrypt com salt individual. O servidor armazena apenas o hash dos identificadores de sessão, e o navegador recebe o cookie com `HttpOnly` e `SameSite=Strict`. Em HTTPS, o cookie também usa `Secure`.

A revisão acrescentou CSP, bloqueio de frames, política de referência `no-referrer` e HSTS em HTTPS. Requisições POST de outro site são recusadas. A linha de acesso registra método e código HTTP, omitindo caminho e parâmetros. O cadastro e o provisionamento por terminal exigem senhas de 12 a 1.024 caracteres. A política de cadastro não altera as credenciais existentes.

Trecho de `server.py` que restringe a política de conteúdo e o transporte.

```python
self.send_header('Content-Security-Policy',
                 "default-src 'none'; script-src 'self'; style-src 'self'; "
                 "img-src 'self'; connect-src 'self'; base-uri 'none'; "
                 "form-action 'self'; frame-ancestors 'none'")
if self.server.scheme == 'https':
    self.send_header('Strict-Transport-Security', 'max-age=31536000')
```

`python3 -m unittest discover -s tests -q` executou 18 testes com sucesso. As regressões verificaram cabeçalhos em HTTP e no modo HTTPS simulado, sinalizadores dos cookies, rejeição de POST entre sites com HTTP 403, política de senha, isolamento entre perfis, encerramento de sessões e autorização de operadores e gestores.

A senha legada do gestor usada durante o desenvolvimento precisa ser substituída antes da exposição à rede. A validação HTTPS com o certificado do ambiente final e a auditoria independente permanecem pendentes. [Cartão de segurança no Trello](https://trello.com/c/RJanK4Y6)

## Aula 05 — Entrega parcial integrada do StockLab 1.5

### O que mudou e por quê

O StockLab integrou o acesso ao estoque, a aprovação de operadores e as preferências de uso para separar responsabilidades na operação diária. No modo compartilhado, o servidor valida credenciais e permissões e persiste estoque e perfis em SQLite. No modo de demonstração, o estoque e o tema ficam no navegador. O protótipo Figma apresenta a navegação proposta. Os fluxogramas editáveis documentam as regras de negócio.

| Demanda | Impacto e resultado | Evidência |
| --- | --- | --- |
| Acesso compartilhado | `index.html`, `app.js` e `server.py` integram cadastro, sessão, aprovação, estoque e perfil. | Testes de cadastro, rotas privadas, aprovação e isolamento de perfis. [Login e rotas](https://trello.com/c/duT4bZX8) · [Perfil](https://trello.com/c/PN2QHjyy) |
| Retirada de produtos | A inativação preserva saldo, SKU e histórico, com reativação pelo gestor. | Política aprovada e descrita na seção D4. [Cartão D4](https://trello.com/c/Y2WXtCDk) |
| Interface e acessibilidade | `styles.css` e `app.js` integram transições, movimento reduzido, estados de operação e catálogo responsivo. | [Desktop](docs/evidencias/d17-5-depois-desktop.png) · [Celular](docs/evidencias/d17-5-depois-mobile.png) |
| Documentação visual | O protótipo registra os fluxos da versão e o Draw.io organiza as regras do sistema. | [Protótipo](https://www.figma.com/design/M2IPAC8CPCrBMuALDtfrmm/StockLab?node-id=38-339) · [Fluxogramas](docs/modelos/Fluxogramas_StockLab.drawio) |
| Conexão e segurança | O login consulta o servidor. As respostas usam política de conteúdo e controles de sessão. | [Captura do login](docs/evidencias/login-conexao-desktop.png) · [Conexão](https://trello.com/c/uStwQUg1) · [Segurança](https://trello.com/c/RJanK4Y6) |

### Demonstração da entrega

1. Abra o modo compartilhado com um banco de demonstração e uma conta gestora provisionada. Mostre o indicador **Servidor online** no login.
2. Em outra sessão, cadastre um operador com dados fictícios. Entre com Gmail ou usuário e senha. Mostre a tela de acesso e clique em **Solicitar código**.
3. Na sessão do gestor, abra **Usuários**, atualize a lista e confirme o acesso do operador. Mostre o código de referência com dados fictícios.
4. Volte à sessão do operador. Mostre a abertura automática do estoque, consulte **Produtos** e altere o nome de exibição em **Meu perfil**. Reabra o perfil para demonstrar a persistência. Alterne o tema para demonstrar a preferência da interface.

O servidor precisa estar ativo. A primeira inicialização do catálogo exige uma sessão de gestor. As verificações automatizadas usam bancos temporários. O protótipo demonstra a navegação, e o aplicativo em execução demonstra a autenticação e a persistência.

### Pendências e definição de pronto

- O indicador do login tem rota e capturas verificadas. As transições para indisponibilidade e perda de conexão ainda precisam de conferência no navegador.
- O ensaio de estoque compartilhado foi feito em dois contextos locais. A validação do cartão #51 ainda depende de dois computadores físicos e HTTPS com certificado confiável.
- A exposição à rede depende de substituir a senha de desenvolvimento do gestor e validar o certificado no ambiente final.
- O Trello deve identificar o responsável de cada demanda. Onde não houver responsável indicado, a atribuição precisa ser confirmada pela equipe.

Uma demanda concluída tem proposta atendida, implementação preservada, fluxo demonstrável, evidência vinculada e limitações registradas. A versão 1.5 é entregue como parcial com as pendências acima. [Enunciado da Aula 05](docs/aulas/SENAI_Aula_05_Sem_Cronograma.pdf)

## Cartão #71 — Imagem, peso e dimensões dos produtos

Os formulários **Novo produto** e **Editar produto** aceitam um link direto HTTPS para a imagem e exibem uma prévia. Peso em kg e comprimento, largura e altura em cm podem ser preenchidos separadamente. Os campos são opcionais para todo o catálogo. Limpar um campo remove o dado correspondente ao salvar. Os detalhes do produto exibem a imagem e as medidas registradas. Os dados são persistidos no navegador no modo local e no SQLite no modo compartilhado. [Cartão #71 no Trello](https://trello.com/c/zy7EV6jS)

No Chrome a 390 px, foram verificados a prévia com uma imagem de teste, a edição de um produto existente, a consulta das medidas após recarregar e o cadastro de um novo produto. A suíte passou com 19 testes. O novo teste da API verifica persistência, remoção de dados, compatibilidade com clientes anteriores e rejeição de valores inválidos.

[Captura do formulário de edição com a imagem ilustrativa, o peso e as três dimensões preenchidas](docs/evidencias/card-71-edicao-imagem-medidas.png)

### Miniaturas no catálogo

A tabela e a visualização em cards exibem uma miniatura ao lado do nome e do SKU. O quadro **Sem imagem** aparece quando o endereço está vazio ou não carrega. No Chrome, as duas visualizações foram verificadas com uma imagem válida, um produto sem imagem e um endereço indisponível. [Captura do catálogo no tema escuro](docs/evidencias/card-71-miniaturas-catalogo.png)

## Cartão #72 — Gráfico circular de indicadores do estoque

A **Visão geral** exibe o gráfico abaixo de **Estoque em atenção** e **Últimas movimentações**. A legenda usa os mesmos totais do painel. Os anéis mostram a proporção de produtos ativos no catálogo, a proporção de unidades em produtos ativos e a proporção de produtos ativos com alerta. **Mais detalhes** abre o detalhamento e oferece atalhos para **Produtos** e **Reposição**. [Cartão #72 no Trello](https://trello.com/c/nJev6fjd)

Em **Mais detalhes**, três gráficos circulares mostram separadamente produtos ativos e inativos, unidades em produtos ativos e inativos, e produtos ativos com e sem alerta. Cada gráfico apresenta as contagens na legenda.

No Chrome, a demonstração exibiu 8 produtos, 61 unidades e 4 alertas. A conferência verificou a renderização dos três gráficos, a navegação para Reposição, o layout do painel a 390 px e o estado de catálogo vazio. A suíte passou com 19 testes.

- [Gráfico na visão geral](docs/evidencias/grafico-estoque-visao-geral.png)
- [Janela Mais detalhes](docs/evidencias/grafico-estoque-mais-detalhes.png)

Cada gráfico tem um botão **Informação**. O quadro de produtos lista os ativos e inativos por nome e SKU. O de unidades acrescenta o saldo individual. O de alertas lista os produtos ativos com e sem alerta, com o saldo de cada um. **Fechar** recolhe apenas a lista correspondente e devolve o foco ao botão do quadro. A abertura independente, as listas e o fechamento foram conferidos no Chrome. [Captura dos três quadros com as listas abertas](docs/evidencias/grafico-estoque-listas-informacao.png)

## Migração para JavaScript e LocalStorage — 02/12/2026

A versão atual é executada no navegador. O `index.html` carrega `app.js`, que controla o catálogo, as movimentações, o inventário, os indicadores e as cópias de segurança. O estoque usa a chave `stocklab.demo.v14` do LocalStorage, vinculada ao endereço e ao perfil do navegador. Para executar, abra o projeto no Live Server e use o mesmo endereço em que o estoque foi salvo. [Instruções de execução e importação](LEIA-ME.txt)

O estoque legado foi exportado antes da remoção do SQLite, com 8 produtos e 3 movimentações. Os backups JSON foram preservados. O `server.py` e as chamadas à API Python foram retirados. Login compartilhado, gestão de contas, auditoria administrativa e backups automáticos do servidor passam a integrar apenas o histórico da versão anterior. Senhas e sessões ficaram fora da migração.

Em **Backups**, o usuário pode baixar o estoque atual ou abrir e revisar uma cópia JSON antes de restaurá-la. A restauração verifica a integridade do arquivo e guarda o estoque anteriormente salvo, quando existe, na chave `stocklab.demo.v14.before-import`.

### Evidências da validação local

| Cenário | Resultado observado no Chrome com perfil temporário |
| --- | --- |
| Revisar e restaurar a cópia JSON | A janela de revisão mostrou 8 produtos e 3 movimentações. |
| Recarregar após a restauração | O conteúdo completo do LocalStorage coincidiu com o conteúdo exportado do SQLite. O estado anterior foi preservado separadamente. |
| Cadastrar e editar produto | O cadastro e a edição com imagem e medidas funcionaram. Os detalhes persistiram após recarregar. |
| Registrar saída e inventário | A saída reduziu o saldo em uma unidade e acrescentou uma movimentação. A contagem de inventário e o responsável persistiram após recarregar. |

Os três módulos de testes Python foram preservados como histórico e são pulados na versão sem servidor. A validação acima foi feita diretamente na interface do navegador.

- [Revisão da cópia antes da restauração](docs/evidencias/localstorage-revisao-backup.png)
- [Estoque restaurado após recarregar](docs/evidencias/localstorage-estoque-apos-recarga.png)

## Modo compartilhado em JavaScript

O modo compartilhado foi reintroduzido com `server.js`, em Node.js, após a retirada do servidor Python. O estoque compartilhado fica em um arquivo JSON do computador servidor. O modo local segue usando o LocalStorage do navegador. Um backup JSON pode ser transferido do modo local para o compartilhado com revisão antes da substituição. [Instruções dos dois modos](LEIA-ME.txt)

No Chrome, dois clientes conectados ao mesmo servidor consultaram o produto cadastrado em um deles. Ao tentar registrar duas saídas de três unidades sobre o mesmo saldo de quatro, apenas a primeira foi gravada. O segundo cliente preservou o formulário e, depois de fechá-lo, atualizou para uma unidade. O servidor foi reiniciado e manteve o mesmo saldo e histórico. A verificação usou dois clientes na mesma máquina. O teste em dois computadores físicos permanece pendente.

## Revisão do modo compartilhado e do catálogo — 03/12/2026

| Correção | Resultado observado |
| --- | --- |
| Usuários e Auditoria | As duas áreas voltaram ao modo compartilhado para gestores. No Chrome, um gestor aprovou um cadastro fictício, consultou a aprovação e as edições do estoque na auditoria e abriu a página seguinte de registros. A API rejeitou consultas administrativas do operador. |
| Meu perfil, foto e presença | A foto aparece no botão circular e ao lado do nome na lista. O cargo aparece abaixo do nome na lista e como etiqueta no perfil. O Chrome confirmou o envio da foto, a sincronização do nome entre sessões e o aro de presença. Ao fechar uma das duas abas, a conta permaneceu online enquanto a outra estava aberta. |
| Credenciais compartilhadas | O login aceita usuário, nome de exibição ou Gmail fictício. O endereço cadastrado aparece no perfil. As verificações confirmaram o bloqueio de duplicidades e a entrada com um nome de exibição que contém espaços. A troca de senha exige a senha atual e encerra as demais sessões da conta. O formulário orienta a escolher uma senha forte. |
| Edição em cards | A tabela e os cards usam as mesmas ações e permissões. Nos cards, **Ver detalhes** fica à esquerda e **Editar** à direita. No Chrome, o gestor abriu o formulário pelo card e alterou o preço. A consulta do operador exibiu **Ver detalhes**. |
| Categorias importadas | O Chrome confirmou que uma categoria fora da lista padrão aparece nos filtros de **Produtos** e **Reposição**. Após editar e salvar o produto, a categoria continuou gravada. |
| Orientação para inativar | O aviso que indica a ação **Editar** agora aparece apenas para quem tem permissão de edição. A conferência foi feita na sessão do operador. |
| Navegação pelo gráfico | O atalho fecha o detalhamento antes de mostrar a seção de destino. No Chrome, o atalho **Ver catálogo** abriu **Produtos** e deixou o foco no título da página. |

### Organização e verificação

O código foi organizado em `src/client`, `src/server` e `src/shared`. Os roteiros, as evidências e os modelos ficam em `docs`. O `index.html` continua sendo a entrada do modo local e `node server.js` inicia o modo compartilhado. As verificações da versão anterior foram preservadas no histórico do Git. [Arquitetura e instruções de execução](LEIA-ME.txt)

A verificação usou Chrome, contas fictícias e arquivos de dados temporários. Foram conferidos a abertura direta do `index.html`, o catálogo, a autenticação, a aprovação, a auditoria, a operação do perfil e a separação entre os modos. A tabela acima registra os resultados observados durante a execução.

- [Interface, filtros e ações do catálogo](src/client/app.js)
- [Layout e alinhamento das ações dos cards](src/client/styles.css)
- [Rotas, permissões e persistência do servidor Node.js](src/server/index.js)
