# Plano de construção do PDV Balcão

Atualizado em 29 de dezembro de 2026. As fases 0 a 2 estão em construção; o que já foi feito e o que falta estão na seção 6. Este plano e o [DESIGN.md](DESIGN.md) são os dois documentos de partida, e o nome "PDV Balcão" é provisório.

## 1. O que vamos construir

Um ponto de venda (PDV) que roda no navegador, para comércio de bairro. A primeira loja é uma lanchonete com mais de 100 pedidos por dia e **uma pessoa só no atendimento**, que cuida do balcão e do WhatsApp ao mesmo tempo. O núcleo serve a qualquer loja. O que é próprio de um tipo de comércio entra como módulo que cada loja liga ou desliga.

Três metas guiam as decisões:

1. Um lanche comum é vendido em **três toques**: produto, "Receber" e a forma de pagamento.
2. Um cliente conhecido repete o último pedido em **um toque**, depois de encontrado pelo telefone.
3. Quem vende **nunca perde a fila de vista**.

## 2. Decisões já tomadas

| Decisão | Motivo |
|---|---|
| Núcleo igual para todas as lojas, com módulos | Atender qualquer comércio sem refazer o sistema |
| Lanchonete primeiro | É a loja disponível para testar e a que mais sofre com um atendente só |
| Um sistema só, instalado na internet ou num computador da loja: FastAPI, PostgreSQL e React | Na internet, atualiza várias lojas de uma vez, com as regras fiscais mudando em 2027. No computador da loja, fica privado e não depende da internet |
| Dados separados por loja desde o primeiro dia | Fazer isso depois custa caro |
| Dinheiro em centavos inteiros e quantidade em milésimos inteiros | O navegador soma o pedido na hora e não tem número decimal exato |
| Sem TanStack Query e sem Zustand | O dono do projeto prefere não depender delas. O pedido usa o estado do próprio React |
| Estilo Botanical Grocer Ledger, com ajustes | Escolha do dono do projeto. Está detalhado no [DESIGN.md](DESIGN.md) |
| Emissão de nota por serviço pronto no começo (Focus NFe) | O formato da nota muda várias vezes por ano |
| A IA nunca calcula preço nem imposto | Um modelo de linguagem pode errar conta |

### Decisões do dono durante a construção (28 e 29/12/2026)

- Cada **categoria** diz se controla estoque: bebidas sim, lanches e porções não. O que não controla não mostra quantos dá para vender.
- Produto que controla estoque e nunca foi contado vende sem limite, até a primeira contagem.
- Produto que já teve movimento não troca de unidade nem vira composto: cadastra-se outro.
- Produtos e estoque se dividem e se filtram por categoria.
- No balcão, o atendente pode digitar o nome da pessoa e a mesa.
- O atendente cancela sozinho o pedido que ainda não foi pago. O que já foi pago pede a senha do dono.
- A entrega tem taxa variada, escrita pelo atendente em cada pedido. O atendente não dá desconto.
- Fornecedores e compras ficam para depois. O backup diário entra junto com a instalação, no fim da fase 2.
- O sistema vai ser mostrado no portfólio e apresentado a futuros clientes. Precisa rodar dos dois jeitos: num computador só da loja, sem depender da internet, e hospedado na internet.
- Ainda não há impressora: o cupom é uma prévia na tela, já no formato de 80 mm.
- Do projeto [Sis-Pdv-Controle-Estoque](https://github.com/HEITORHOG1/Sis-Pdv-Controle-Estoque) (licença MIT) vêm ideias, sem código copiado: código de barras no produto, volta da venda interrompida, valores rápidos no dinheiro com aviso de valor estranho e preço de custo visível só para o dono.

## 3. Fora do escopo

Farmácia, posto de combustível e loja só de serviço, que têm regras fiscais próprias. Também ficam fora, por enquanto, lojas em outros estados que não o Paraná, SPED, balança, etiquetas e fiado.

## 4. Como o design guia a construção

O [DESIGN.md](DESIGN.md) é a única fonte das cores, letras, medidas e regras de tela. Ele passou no verificador oficial do formato sem erros nem avisos, e todas as combinações de cor tiveram o contraste medido.

Duas telas já foram desenhadas só com os valores do arquivo, em três capturas, para provar que o desenho funciona:

- [Venda em 1366 × 768](docs/telas/venda.png)
- [Venda em tablet, 1024 × 768](docs/telas/venda-tablet.png)
- [Cozinha](docs/telas/cozinha.png)

Esse teste achou quatro problemas, já corrigidos no arquivo: o verde original não tinha contraste com texto branco, quatro colunas não cabiam no tablet, a fila não tinha como mostrar todos os pedidos no pico e a fonte trocava "(6)" por um número dentro de círculo.

### Como o código fica preso ao design

- **Tema gerado:** o arquivo de tema do Tailwind sai do `DESIGN.md` por comando. Um teste falha se os dois estiverem diferentes.
- **Sem cor solta:** um teste falha se algum componente tiver cor escrita à mão.
- **Uma peça por componente:** cada componente do `DESIGN.md` vira um componente React com o mesmo nome, e as telas são montadas só com eles.

### O que toda tela precisa cumprir para ser considerada pronta

| Regra | Como é conferida |
|---|---|
| Todo alvo de toque tem pelo menos 48 × 48 px | Teste no navegador mede cada botão, link e campo |
| Total, "Receber" e fila ficam visíveis sem rolar | Teste em 1366 × 768 e 1024 × 768, com 40 produtos e 30 itens no pedido |
| Nenhum texto menor que 14 px | Teste lê o tamanho de todo texto da tela |
| Contraste e nomes acessíveis | Verificação automática de acessibilidade em cada tela |
| Um só botão verde cheio | Teste conta os botões primários |
| Funciona sem mouse | Teste faz uma venda só com teclado: F2, F4, F9 e Esc |
| Aparência não muda sem querer | Captura de cada tela comparada com a anterior |

## 5. Arquitetura

```text
Navegador da loja (Chrome em tela cheia)
  ├─ Venda, estoque, clientes, caixa        paleta clara
  └─ Cozinha, em outro aparelho             paleta escura
        │ HTTPS
        ▼
API em FastAPI  ──►  PostgreSQL (uma base, dados separados por loja)
        │
        ├─►  Emissor fiscal (Focus NFe)         fase 3
        ├─►  Mercado Pago (Pix e maquininha)    fase 5
        └─►  WhatsApp oficial da Meta           fase 5
```

- **Fila e cozinha** se atualizam por consulta a cada 3 segundos. Só troco por conexão permanente se a loja sentir atraso.
- **Impressão:** o cupom aparece na tela, no formato de 80 mm. Quem tiver impressora térmica imprime pelo próprio navegador; imprimir sem perguntar fica para quando houver uma para testar.
- **Cozinha** é uma tela. A via impressa é opcional.
- **Sem internet** (fase 4): o navegador guarda os pedidos e envia quando a conexão volta. Para isso, desde a fase 2 cada pedido nasce com um identificador criado no próprio aparelho, que impede duplicar no reenvio.
- **Emissor fiscal** fica atrás de uma única interface, para poder trocar o Focus NFe pela biblioteca livre [nfelib](https://github.com/akretion/nfelib) quando o volume justificar.

### Pastas

```text
pdv/
├── DESIGN.md              regras visuais
├── PLANO.md               este plano
├── docs/                  telas de referência, licenças e decisões
├── backend/
│   ├── app/routers/       rotas, uma por assunto
│   ├── app/services/      regras de negócio
│   ├── app/models/        tabelas
│   ├── app/schemas/       formatos de entrada e saída
│   └── tests/
├── frontend/
│   ├── src/styles/        tema gerado do DESIGN.md e fontes
│   ├── src/components/    um componente por item do DESIGN.md
│   ├── src/pages/         telas
│   ├── src/api/           chamadas à API
│   └── tests/
└── docker-compose.yml     PostgreSQL, API e site, como no Gestor Financeiro
```

## 6. Padrões a seguir

O projeto novo copia a forma do Gestor Financeiro IA, do mesmo autor, que fica na pasta ao lado.

| Assunto | Onde está o exemplo | Padrão |
|---|---|---|
| Nomes | `../gestor-financeiro-ia/backend/app/routers/transacoes.py:50` | Rotas, campos e funções em português (`listar_transacoes`). Classes de modelo em inglês |
| Erros | `../gestor-financeiro-ia/backend/app/routers/transacoes.py:149` | `HTTPException` com o código certo e mensagem em português |
| Registro | `../gestor-financeiro-ia/backend/app/scheduler.py:18` | `logging.getLogger("app.<módulo>")` |
| Acesso a dados | `../gestor-financeiro-ia/backend/app/database.py:26` e `app/services/transactions.py:65` | Sessão assíncrona por dependência. A regra fica no service, a rota só chama |
| Testes | `../gestor-financeiro-ia/backend/tests/conftest.py` | pytest assíncrono contra um PostgreSQL de teste, usando a mesma fábrica de sessão do sistema |
| Separação por loja | Projeto Compras Industriais (repositório `AutomatizadorOrdensDeCompras`) | Filtro em um lugar só, com teste que falha se o filtro for retirado. Conferir o arquivo ao começar |

**Onde este projeto se afasta do Gestor:** o Gestor guarda dinheiro em decimal (`app/models/transaction.py:31`). Aqui o dinheiro é guardado em centavos inteiros, pelo motivo da seção 2.

**Método de trabalho: a fábrica.** O PDV é construído pelo método do playbook "Como construir uma fábrica de software" (Shubh Jain, edição 2027), o mesmo do portfólio. As regras estão em [AGENTS.md](AGENTS.md), e os scripts, em `factory/`.

| Estação | O que acontece | Onde |
|---|---|---|
| Pedido | Uma função inteira, com "Agora", "Quero", "Prova" e "Não faça" | `orders/NN-nome.md` |
| 1. Isolar | Cada pedido ganha uma cópia própria do código | `./factory/new.sh` |
| 2. Construir | Só o que o pedido diz, no lugar certo | guia `where-code-goes` |
| 3. Provar | O teste falha no código antigo e passa no novo | `./factory/prove.sh` |
| 4. Entregar | Classificação de risco, cartão e leitura de outro modelo | `factory/risk.py`, `cards/NN-nome.md` |
| Placar | Uma linha por pedido | `factory/log.csv` |

Três adaptações ao PDV:

- **Linha de construção.** Não há envio ao GitHub, então não há pull request. Os pedidos provados e revisados são juntados na branch `construcao`. A `main` só recebe código quando o dono do projeto aprovar, de uma vez ou aos poucos.
- **Risco.** Logins, dinheiro, venda, pedido, cozinha, pagamento, estoque, caixa, relatórios, configurações, pacotes, migrações, a própria fábrica, o `DESIGN.md` e linha trocada em teste são sempre risco alto. Um pedido de risco alto só entra se a ordem dele disser que isso era esperado.
- **Tamanho.** Por decisão do dono em 28/12/2026, para entregar mais rápido, cada pedido traz uma função inteira, regra e tela juntas, em até 1.000 linhas. Antes o limite era 400.
- **Revisão conforme o risco.** O que o classificador chama de risco alto só entra com nota 5 de 5. O resto passa por uma leitura, e repete só se ela achar um defeito de verdade. As notas opcionais vão para [docs/ajustes-finais.md](docs/ajustes-finais.md) e são resolvidas juntas, no fim.

### O que falta até o fim da fase 2

As regras de venda, estoque, caixa, fila e cancelamento estão prontas na API. Faltam as telas e a entrega:

1. Menu e produtos (30)
2. Clientes e loja (34)
3. Estoque por categoria, com receita e adicionais (35)
4. Caixa e janela de pagamento (36)
5. Venda (37)
6. Fila e cozinha (38)
7. Relatório do dia (39)
8. Cupom na tela (40)
9. Dia simulado de 100 pedidos e ajustes finais
10. Instalação no computador da loja e na internet, com backup diário

## 7. Fases

**Decisão de 28/12/2026:** as fases 0, 1 e 2 serão construídas agora. As fases 3, 4 e 5 ficam adiadas, sem data. Até a fase 3 existir, a loja continua emitindo nota fiscal como faz hoje.

### Fase 0: base do projeto e do design

**Complexidade: média.**

- Repositório privado, pastas, PostgreSQL local e testes rodando a cada envio.
- Tema gerado do `DESIGN.md` e as duas fontes guardadas no projeto, com a função `liga` da Rethink Sans desligada.
- Componentes de base: botões, campo, selo, cartão, bloco de produto, linha do pedido, teclado numérico, janela, menu, tabela e medidor de estoque.
- **Galeria:** uma página, só no ambiente de desenvolvimento, com todos os componentes em todos os estados, nas duas paletas.

**Pronto quando:** a galeria reproduz as três telas de referência, e os testes da seção 4 passam nela.

### Fase 1: lojas, usuários, produtos, clientes e estoque

**Complexidade: média.**

| Tela | Componentes do DESIGN.md |
|---|---|
| Entrar | `text-field`, `button-primary`, `field-error` |
| Produtos: lista e cadastro com receita e adicionais | `table-row`, `card`, `text-field`, `badge-low`, `badge-out` |
| Clientes: busca por telefone, endereços e histórico | `table-row`, `text-field`, `card` |
| Estoque: saldo, entrada, perda e contagem | medidor de estoque, `table-number`, `button-secondary` |
| Configuração da loja: nome, logo, módulos e tempo de atraso | `card`, `text-field` |

**Regras:**

- Perfis de **dono**, **atendente** e **cozinha**. A cozinha só vê a fila e marca "Pronto".
- Dois tipos de produto: **unidade** (refrigerante) e **composto** (x-bacon, com receita dos ingredientes principais). Variação e peso entram quando uma loja precisar.
- Adicional também pode baixar estoque: "bacon extra" baixa uma porção de bacon.
- O estoque é um livro de movimentos. O saldo é sempre a soma das entradas e saídas, nunca um número editado à mão.
- O cadastro de produto já tem os campos fiscais (NCM, CEST, origem e classificação dos impostos novos), ainda opcionais, para a loja não recadastrar tudo na fase 3.

**Pronto quando:** o saldo bate com os movimentos em todos os testes, e nenhuma rota devolve dado de outra loja.

### Fase 2: venda, fila, cozinha, pagamento, caixa e relatórios

**Complexidade: alta.** É a fase que resolve o problema do atendente.

| Tela | Componentes do DESIGN.md |
|---|---|
| Venda | `product-tile`, `category-tab`, `segmented-option-active`, `order-panel`, `order-line`, `order-total`, `button-receive`, `queue-card` |
| Adicionais e observações | janela, `button-secondary`, `button-primary` |
| Pagamento | janela, `keypad-key`, `amount-display` |
| Fila completa | `queue-card`, `badge-ready`, `badge-late`, `badge-ok` |
| Cozinha | `kitchen-page`, `kitchen-card`, `kitchen-order-number`, `kitchen-removal`, `kitchen-button-ready` |
| Caixa: abrir, sangria, suprimento e fechar | `card`, `amount-display`, `keypad-key` |
| Relatórios do dia | `table-row`, `table-number`, `card` |
| Cupom de 80 mm: via da cozinha e via do cliente | regras de impressão do DESIGN.md |

**Regras:**

- O pedido tem duas situações separadas: **preparo** (na fila, pronto, entregue ou cancelado) e **pagamento** (a receber ou pago). Assim uma entrega vai para a cozinha antes de ser paga.
- O número do pedido é uma sequência do dia, por loja.
- O pedido guarda o nome e o preço de cada item como estavam na hora da venda. Mudar o cardápio depois não altera pedido antigo.
- O estoque baixa quando o pedido vai para a cozinha. No cancelamento, o sistema pergunta se o lanche já foi feito: se foi, vira perda, e se não foi, o estoque volta.
- Cancelar pede motivo e fica registrado com o nome de quem cancelou.
- No fechamento do caixa, a pessoa digita o que contou antes de ver o valor esperado.
- A forma de pagamento pode ser corrigida até o fechamento do caixa, com registro de quem mudou.

**Pronto quando:** um dia simulado de 100 pedidos fecha sem diferença de caixa nem de estoque, o lanche comum sai em três toques e a tela de venda passa em todos os testes da seção 4.

**Atenção:** até a fase 3, a loja continua emitindo nota fiscal como faz hoje.

### Fase 3: NFC-e com os impostos de 2027

**Complexidade: alta.**

- Dados fiscais da loja: regime, certificado digital e código de segurança da SEFA.
- Motor de impostos com regras que têm data de início e de fim, conferido nos testes contra as duas calculadoras oficiais da Receita Federal.
- Emissão, cancelamento e contingência da NFC-e, de balcão e de entrega.
- Devolução por NF-e, ligada ao item da venda original.
- Tela de pendências fiscais: produtos sem classificação e notas recusadas, com o motivo em português.
- Pacote mensal para o contador, com os arquivos das notas.

**Pronto quando:** as notas de teste são autorizadas no ambiente de homologação da SEFA-PR e o contador da loja aprova uma amostra.

### Fase 4: venda sem internet e teste na lanchonete

**Complexidade: alta.**

- O navegador guarda cardápio, clientes e pedidos, e segue vendendo sem conexão. Um aviso fixo mostra "Sem internet: 3 pedidos para enviar".
- Nota em contingência pelo programa local do emissor fiscal, enviada em até 24 horas.
- O backup diário não espera esta fase: entra com a instalação, no fim da fase 2.
- Um mês de uso real na lanchonete, com as medidas da seção 1 anotadas antes e depois.

**Pronto quando:** uma tarde inteira sem internet é vendida e sincronizada sem pedido duplicado nem perdido.

### Fase 5: pedido sem digitação

**Complexidade: alta.** Cada item abaixo é uma entrega separada.

1. **Cardápio por link, com Pix automático.** O cliente monta o pedido no celular e o pagamento é confirmado sozinho. O visual segue o mesmo `DESIGN.md`, com as regras de celular.
2. **Maquininha integrada**, pelo Mercado Pago Point.
3. **WhatsApp oficial**, com o link do cardápio, os avisos de pedido e a caixa "Precisa de você".
4. **Agente de IA** que entende pedido por texto e áudio. O cliente confirma o resumo antes de ir para a cozinha.

## 8. Regras fiscais que o sistema precisa seguir

Levantadas em 28 de dezembro de 2026. **O contador da loja valida tudo antes de a fase 3 entrar em uso.**

| Regra | Fonte | Confirmada em fonte oficial |
|---|---|---|
| CBS, IBS e Imposto Seletivo passam a ser cobrados em 01/03/2027. PIS e Cofins valem até 28/02/2027 | [Comunicado da Receita e do Comitê Gestor, 24/12/2026](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/dezembro/comunicado-conjunto-receita-federal-do-brasil-2013-rfb-e-comite-gestor-do-ibs-2013-cgibs) | Sim |
| Empresa do Simples que recolhe tudo no DAS não muda a nota até 28/02/2027 | Mesmo comunicado | Sim |
| A partir de 01/03/2027, a nota do Simples informa a alíquota efetiva de CBS e IBS, em campos próprios | [Conta Azul](https://ajuda.contaazul.com/hc/pt-br/articles/50798276501133-NF-e-Reforma-Tribut%C3%A1ria-o-que-muda-para-o-Simples-em-2027) e [Tecnospeed](https://blog.tecnospeed.com.br/nt-2026-005-nfe-simples-nacional/) | Não, só em fornecedores |
| No regime regular, as alíquotas de 2027 são CBS 10,4% e IBS 0,1% | Mesmo comunicado | Sim |
| Lanchonete no regime regular tem redução de 40% no que é preparado ali | [Lei Complementar 214, arts. 273 a 276](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm) | Sim |
| Bebida alcoólica e produto pronto de fábrica ficam fora da redução | [Meu Contador Online](https://www.meucontadoronline.com.br/blog/ibs-e-cbs-em-restaurantes/) | Não, confirmar na lei |
| O Imposto Seletivo é pago uma vez, pelo fabricante ou importador. A loja não calcula | [Velo](https://velosistema.com.br/blog/imposto-seletivo-2027/) | Não, confirmar na lei |
| Nota de entrega precisa do endereço do cliente e dos dados de quem entrega | [Regras de validação da SEFA-PR](https://moc.sped.fazenda.pr.gov.br/NFe_NFCe/RegrasDeValida%C3%A7%C3%A3o.html) | Sim |
| Sem internet, a nota é enviada em até 24 horas | [SEFA-PR](https://sped.fazenda.pr.gov.br/NFCe/Pagina/Contingencia). O [manual](https://moc.sped.fazenda.pr.gov.br/NFe_NFCe/ContingenciaNFCe.html) fala em um dia útil, e o sistema usa o prazo mais curto | Sim |
| A devolução sai por NF-e, ligada ao item vendido | [Apogeu](https://apogeu.tech/blog/nfce-ibs-cbs-pdv-supermercado) | Não, só em fornecedor |
| Novas validações da nota entram em 22/03 e 26/04/2027 | [Migrate](https://migrate.info/blog/brasil/nt-2025-002-v1-61-regras-validacao-prazos) e [nota técnica](https://cgibs.gov.br/upload/arquivos/202612/18063654-acesse-a-nt-2025-002-v1-61-rtc-nf-e-ibs-cbs-is-atc-16-cgibs-e-rfb-1.pdf) | Em parte: só a data de 26/04 |
| ICMS e substituição tributária continuam valendo | Regra atual, sem mudança em 2027 | Confirmar com o contador |

O adiamento para março ainda [depende do plenário do STF](https://lefosse.com/noticias/alerta/stf-adia-cobranca-cbs-ibs-imposto-sel/). Por isso todas as datas ficam em tabela, e nenhuma fica escrita dentro do código.

## 9. Custos mensais previstos

| Item | Valor | Observação |
|---|---|---|
| Emissão de notas | Cerca de R$ 200 por loja | [Focus NFe](https://focusnfe.com.br/precos/): R$ 62,90 com 500 notas, mais R$ 0,055 por nota extra. Conta feita para 3.000 notas no mês |
| Hospedagem | A consultar no fim da fase 2, só para quem usar na internet | Precisa rodar a API e o PostgreSQL, com backup diário |
| Maquininha e Pix | A consultar | Taxas do Mercado Pago |
| WhatsApp oficial | Cerca de R$ 154, só na fase 5 | 1.000 mensagens grátis por mês e R$ 0,035 por mensagem depois, para 60 pedidos por dia com 3 mensagens cada |

O custo da nota pesa no preço da mensalidade. É o principal motivo para avaliar a biblioteca livre depois.

## 10. Riscos

| Risco | Gravidade | O que fazer |
|---|---|---|
| Produto com classificação fiscal errada, e nota recusada com fila no caixa | Alta | Tela de pendências, validação antes de enviar e contador aprovando o cadastro |
| Regras fiscais mudando de novo | Alta | Regras com data em tabela e testes contra as calculadoras oficiais |
| "Para qualquer comércio" virar uma lista sem fim | Alta | Módulo novo só entra quando uma loja real precisar |
| Internet cair no pico antes da fase 4 | Média | 4G do celular como reserva e aviso claro na tela |
| Impressão silenciosa não funcionar em algum modelo de impressora | Média | Testar quando houver uma impressora. Até lá, o cupom é visto na tela. Reserva: um programa pequeno de impressão |
| Tela de venda lenta em computador fraco | Média | Medir no computador da loja, e não só no de desenvolvimento |
| Um atendente tocar na forma de pagamento errada | Baixa | Correção permitida até o fechamento do caixa |

## 11. O que depende da loja

Nada disto impede as fases 0 e 1.

- **Para usar numa loja de verdade:** modelo do computador e da impressora, se houver, e um aparelho para a tela da cozinha.
- **Para a fase 3:** CNPJ e regime da empresa, certificado digital A1, código de segurança (CSC) da SEFA-PR e o contato do contador.
- **Para a fase 5:** conta no Mercado Pago e decisão sobre o número do WhatsApp.

## 12. Perguntas em aberto

1. De quem é a lanchonete, e ela topa testar durante um mês?
2. Qual é o regime da empresa? O plano considera Simples Nacional comum, no Paraná.
3. Quem prepara os lanches? O plano considera outra pessoa na cozinha, com uma tela.
4. O sistema vai ser vendido por mensalidade a outras lojas? O plano considera que sim.
5. Qual será o nome do sistema?

## 13. Comandos de conferência

Valem a partir da fase 0.

```bash
npx @google/design.md lint DESIGN.md
npx @google/design.md export --format css-tailwind DESIGN.md | diff - frontend/src/styles/theme.css
cd backend && pytest
cd frontend && npx vitest run && npx playwright test
```

## 14. Pronto para começar quando

- [ ] O dono do projeto aprovar este plano e as três telas de referência.
- [ ] O repositório privado for criado.
