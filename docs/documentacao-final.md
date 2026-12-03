# Documentação final do StockLab 1.5

O StockLab é um sistema web fictício de controle de estoque para pequenos comércios. Ele foi desenvolvido na unidade curricular **Projetos de Software**, do SENAI-SP, a partir de uma aplicação legada. A versão 1.5 reúne catálogo, inventário, movimentações e reposição em uma interface que pode funcionar como demonstração individual ou como estoque compartilhado por uma equipe.

## Problema e público

Quem atende ou opera o estoque precisa saber o que está disponível antes de registrar uma retirada. Quem administra a loja precisa identificar divergências, conferir o valor em estoque e planejar reposições. O StockLab atende a essas tarefas com um painel de indicadores, um catálogo identificado por SKU e um histórico das alterações de saldo.

| Perfil | Uso principal |
| --- | --- |
| **Operador** | Consulta os produtos, registra entradas e saídas e acompanha seu histórico e os alertas. |
| **Gestor** | Administra catálogo, inventário e backups. Aprova operadores e consulta atividades administrativas. |
| **Usuário da demonstração** | Explora a aplicação local com dados vinculados ao próprio navegador. |

## Funcionalidades e regras

- **Painel de estoque.** Exibe produtos cadastrados, unidades, valor em estoque e alertas. O valor é calculado somando o preço unitário multiplicado pelo saldo de cada produto. O gráfico detalha ativos, inativos e produtos com alerta.
- **Catálogo.** Tem busca por nome ou SKU, filtros e visualização em tabela ou cards. A imagem por link HTTPS e as medidas são opcionais. Um produto inativo conserva o SKU, o saldo e o histórico e fica fora de novas movimentações, contagens e alertas.
- **Movimentações e inventário.** Entradas aumentam o saldo e saídas o reduzem. O sistema recusa saídas acima do saldo. Uma contagem física permite revisar diferenças e registrar um ajuste com motivo.
- **Relatórios e recuperação.** Catálogo, histórico e reposição têm exportação CSV. Backups JSON permitem revisar a cópia antes de substituir o estoque. A recuperação preserva o estado anterior no armazenamento correspondente quando ele existe.
- **Acesso compartilhado.** Autenticação, aprovação de operadores, perfis, fotos, presença e auditoria usam o servidor Node.js. O login aceita o identificador original, um nome de exibição disponível ou o Gmail fictício vinculado à conta.

## Identidade visual

A marca usa o símbolo **S.** em um quadrado roxo com cantos arredondados e o nome **StockLab**. O azul-marinho estrutura a navegação e o roxo identifica as principais ações. Os desenhos do papel de parede remetem a operações de estoque, com caixas, gráficos, etiquetas e setas.

| Elemento | Aplicação |
| --- | --- |
| Azul-marinho `#0D1730` | Navegação e base da identidade |
| Roxo `#6459DB` | Marca, botões principais e destaques |
| Tema claro `#F5F7FB` e tema escuro `#101829` | Fundos de interface definidos pelos tokens de tema |
| Verde, âmbar e vermelho | Confirmação e disponibilidade, alerta de reposição e erro |
| Inter e fontes do sistema | Tipografia declarada no CSS, com alternativa local conforme o navegador |

A interface adapta tabelas, cards e diálogos a telas estreitas. Os controles usam foco visível e as mensagens de estado incluem texto. O papel de parede usa WebP em versões clara e escura. A animação alterna deslocamento e escala a cada 7,84 segundos por direção e respeita a preferência de movimento reduzido. [Estilos da aplicação](../src/client/styles.css)

## Arquitetura

A aplicação usa **HTML, CSS e JavaScript**. Os dois modos compartilham a interface do estoque e a validação dos dados. O modo local grava no `localStorage`. No compartilhado, o navegador chama a API HTTP do Node.js, que gerencia contas e sessões e persiste os dados em arquivos JSON no computador servidor.

```text
Modo local          Navegador → Interface do estoque → localStorage
Modo compartilhado Navegador → Interface e autenticação → API Node.js → Arquivos JSON
                                         Validação de estoque compartilhada
```

| Caminho | Responsabilidade |
| --- | --- |
| [index.html](../index.html) | Entrada da interface de estoque |
| [src/client](../src/client) | Interface, formulários de autenticação, comportamento e estilos |
| [src/server](../src/server) | Rotas HTTP, sessões, permissões, auditoria e gravação dos dados |
| [src/shared](../src/shared) | Validação de estoque usada nos dois modos |
| [assets/wallpaper](../assets/wallpaper) | Papéis de parede e recursos visuais |
| [docs/evidencias](evidencias) | Capturas dos fluxos verificados |
| [Testes legados no Git](https://github.com/NotFelBro/StockLab/tree/da2fe1c1652a25e68104b91ec0a2e7c380262b25/tests) | Testes históricos do servidor Python/SQLite |

O modo compartilhado usa uma revisão de estoque para detectar conflitos de gravação. Quando um cliente tenta salvar sobre uma revisão antiga, a operação é recusada para que ele confira o saldo atualizado. As senhas são armazenadas como hashes scrypt com salt individual e a sessão usa cookie `HttpOnly` com `SameSite=Strict`. A API confere permissões em cada rota restrita. [Implementação do servidor](../src/server/index.js)

## Entrega e limites

- **Executar localmente.** Abra `index.html`. Para o modo compartilhado, use Node.js 22 ou superior e execute `node server.js` na raiz. [Instruções de execução](../LEIA-ME.txt)
- **Validação registrada.** O projeto foi conferido no Chrome com dados fictícios, incluindo cadastro, aprovação, edição pelo card, presença, atualização de perfis, revisão de cópia e conflito de saídas. Os registros Python/SQLite documentam verificações de uma etapa anterior. [Changelog e evidências](../changelogs.md)
- **Ambiente de entrega.** A configuração Node.js documentada usa HTTP e foi verificada em ambiente local. A validação em dois computadores físicos e o HTTPS com certificado do ambiente final continuam pendentes. Use endereços fictícios e dados de demonstração.
- **Protótipo.** O Figma documenta as telas e simula a navegação. As operações de estoque, autenticação e persistência são demonstradas no aplicativo executável. [Protótipo no Figma](https://www.figma.com/design/M2IPAC8CPCrBMuALDtfrmm/StockLab?node-id=38-339)

## Materiais do projeto

- [Manual do usuário](manual-do-usuario.md)
- [Changelog, decisões e evidências](../changelogs.md)
- [Modelo editável dos fluxogramas](modelos/Fluxogramas_StockLab.drawio)
- [Quadro StockLab no Trello](https://trello.com/b/hODJF9i5/stocklab)
