# StockLab — diagnóstico e plano de evolução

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

**Base do diagnóstico:** leitura de [index.html](index.html), [styles.css](styles.css), [app.js](app.js) e [ANOTACOES.txt](ANOTACOES.txt). A baixa de saída, a falha de gravação e o conflito entre abas foram reproduzidos executando o JavaScript com interface e armazenamento simulados. A sobreposição do aviso foi inferida pelo código e ficou sem validação visual no navegador.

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

<!-- Para incorporar a captura original, salve-a ao lado deste relatório como quadro-stocklab.png e descomente a linha abaixo.
![Captura do quadro StockLab no Trello](quadro-stocklab.png)
-->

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
