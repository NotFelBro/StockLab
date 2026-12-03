# Manual do usuário do StockLab 1.5

O StockLab ajuda a consultar o saldo dos produtos, registrar entradas e saídas e acompanhar o que precisa de reposição. Use este manual para entrar, operar o estoque e administrar as contas da equipe.

## Escolha o modo de uso

| Modo | Como abrir | Onde o estoque fica salvo |
| --- | --- | --- |
| **Local** | Abra o arquivo `index.html` no navegador ou escolha **Abrir modo local** na tela de login. É o modo de demonstração. | No navegador, vinculado ao endereço e ao perfil que você usou para abrir a página. |
| **Compartilhado** | Abra o endereço informado pelo gestor. No próprio computador servidor, o endereço padrão é `http://127.0.0.1:8000/login`. | No computador que executa o servidor. A equipe trabalha sobre o mesmo estoque. |

Ao trocar de modo, você passa a consultar outro estoque. Para levar dados do modo local ao compartilhado, gere um backup no modo local e peça ao gestor que importe a cópia no modo compartilhado. [Instruções para iniciar o servidor](../LEIA-ME.txt)

## Crie sua conta e acesse o estoque

1. Na tela de login, escolha **Criar conta**.
2. Informe um nome de usuário, um Gmail fictício e uma senha exclusiva.
3. Aguarde a liberação pelo gestor. O endereço fictício funciona como identificador de login e o StockLab não envia uma mensagem de confirmação.
4. Entre pelo campo **Usuário/Gmail**. Você pode usar o nome de usuário, o Gmail cadastrado ou o nome de exibição, se ele estiver disponível para sua conta.

| Você pode | Operador | Gestor |
| --- | --- | --- |
| Consultar o painel, catálogo, movimentações e reposição | Sim | Sim |
| Registrar entradas e saídas | Sim | Sim |
| Alterar sua foto, nome, Gmail e senha | Sim | Sim |
| Editar e inativar produtos, conferir inventário e restaurar backups |  | Sim |
| Aprovar operadores, administrar contas e consultar auditoria |  | Sim |

## Consulte produtos e registre movimentações

- Em **Visão geral**, veja o saldo total, o valor em estoque, os alertas e os lançamentos recentes. **Mais detalhes** abre o gráfico e os atalhos para o catálogo e a reposição.
- Em **Produtos**, busque pelo nome ou SKU e use os filtros de categoria, estado ou reposição. Em **Visualização**, escolha **Tabela** ou **Cards**. **Ver detalhes** mostra saldo, situação, histórico e, quando preenchidos, imagem e medidas.
- Em **Movimentações**, clique em **Registrar movimentação**, selecione o produto e escolha **Entrada** ou **Saída**. Informe a quantidade e salve. O formulário mostra o saldo disponível. Se a saída exceder esse saldo, reduza a quantidade e tente novamente.
- No histórico, filtre por período, produto ou tipo e use **Exportar movimentações** para baixar o CSV. Em **Reposição**, consulte quantas unidades faltam para alcançar o mínimo de cada produto ativo. A exportação acompanha o filtro de categoria.

## Administre o estoque e a equipe

### Produtos e inventário

1. Em **Produtos**, use **Novo produto** ou **Editar**. Nos cards, **Editar** fica à direita.
2. Preencha o nome, um SKU único, a categoria, o preço, a quantidade e o estoque mínimo. Imagem e medidas são opcionais. Para a imagem, use um link direto HTTPS.
3. Ao alterar o saldo de um produto, preencha o motivo do ajuste. Para retirá-lo de circulação, deixe a quantidade atual e selecione **Inativo**. O SKU, o saldo e o histórico são preservados. Você pode reativá-lo depois.
4. Para registrar uma contagem física, clique em **Conferir inventário**, informe o saldo contado, o motivo e o responsável. Revise a diferença e confirme a gravação.

### Autorizações e auditoria

1. Abra **Usuários** e clique em **Atualizar lista** para ver os cadastros recentes.
2. Em uma conta com estado **Aguardando aprovação**, clique em **Confirmar acesso** e confirme. O operador já pode entrar com as próprias credenciais.
3. Use **Inativar** para encerrar as sessões de um operador e bloquear o acesso. Use **Reativar** quando quiser restabelecê-lo.
4. Abra **Auditoria** para consultar os registros administrativos e as alterações de estoque. Use **Mostrar registros anteriores** para ir além da primeira página.

O aro verde ao lado da foto indica presença no ambiente compartilhado. A cor azul indica que o servidor não recebeu atividade recente. O estado **Ativo** na tabela indica permissão para entrar e pode aparecer mesmo com a pessoa offline.

### Backups

Em **Backups**, **Criar backup agora** baixa uma cópia JSON do estoque. Para recuperar os dados, selecione **Abrir backup ou estoque local**, confira a lista de produtos e as movimentações da cópia e clique em **Restaurar esta cópia**. A confirmação substitui o catálogo e o histórico do ambiente aberto. Exporte uma cópia do estoque atual antes de confirmar se precisar guardá-la separadamente. O arquivo exportado contém dados do estoque e não inclui contas ou senhas.

## Atualize seu perfil

No modo compartilhado, clique no avatar circular no canto superior direito. Em **Meu perfil**, você pode alterar o nome de exibição, o Gmail e a foto. Para trocar a senha, preencha a senha atual e a nova senha. Ao salvar uma nova senha, as outras sessões da conta são encerradas. Use **Tema** para alternar entre claro, escuro e a preferência do sistema.

## Se alguma operação falhar

| Situação | O que fazer |
| --- | --- |
| **Servidor indisponível** ou conexão recusada | Confira se está usando o endereço informado pela equipe. Peça ao responsável pelo servidor que verifique se o serviço está rodando. |
| Cadastro feito e acesso bloqueado | Aguarde o gestor confirmar o acesso em **Usuários**. |
| O estoque mudou durante uma operação | Confira o saldo e o histórico antes de reenviar. Feche o formulário para sincronizar e abra a operação novamente. |
| Estoque local parece vazio ou diferente | Confira o endereço e o perfil do navegador usados anteriormente. Se necessário, restaure uma cópia JSON. |
| Cópia inválida | Selecione outra cópia JSON do StockLab. O sistema verifica o formato e a integridade antes da restauração. |

[Documentação final do projeto](documentacao-final.md) · [Changelog e evidências](../changelogs.md)
