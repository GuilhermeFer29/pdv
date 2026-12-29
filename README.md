# PDV Balcão

Um ponto de venda (PDV) para lanchonete e comércio de bairro, que roda no navegador. Ele cobre o caminho inteiro de um pedido: a venda no balcão, a fila, a tela da cozinha, o estoque, o caixa e o relatório de quanto a loja ganhou.

Foi desenhado para um caso difícil: **uma pessoa só** atendendo o balcão e o WhatsApp ao mesmo tempo, em pé, com o dedo na tela. Por isso um lanche comum sai em três toques (produto, "Receber" e a forma de pagamento), e a fila nunca some da tela de quem vende.

É um projeto de portfólio, e ainda não tem loja usando. O que ele promete está coberto por testes, inclusive um dia inteiro de 100 pedidos em que o caixa e o estoque precisam fechar sem diferença. As fotos são da loja de demonstração: a lanchonete, as pessoas e as vendas são inventadas.

![Tela de venda: os produtos à esquerda, o pedido com o total e o botão Receber à direita, e a fila embaixo](docs/fotos/venda.webp)

**Neste texto:** [o que ele faz](#o-que-ele-faz) · [experimentar](#experimentar-no-seu-computador) · [instalar numa loja](#instalar-numa-loja) · [desenvolver](#desenvolver) · [testar](#testar) · [como é por dentro](#como-é-por-dentro) · [decisões](#decisões-e-o-porquê) · [como foi construído](#como-foi-construído) · [o que falta](#o-que-ele-ainda-não-faz) · [licença](#licença)

## O que ele faz

**Venda.** É a foto de cima. Balcão, retirada ou entrega. Os mais vendidos vêm primeiro, e cada lanche aceita adicional, "sem cebola" e observação. Um cliente cadastrado repete o último pedido com um toque. Se o computador desligar no meio, a venda volta.

**Pagamento.** Dinheiro com troco, Pix, débito, crédito ou dividido entre eles. O sistema registra a forma e faz as contas; quem confere se o Pix caiu é a pessoa.

![Janela de pagamento em dinheiro, com o valor recebido e o troco](docs/fotos/pagamento.webp)

**Fila.** Os pedidos abertos, há quanto tempo cada um espera e quais passaram da hora. Aqui se entrega e se cancela. O cancelamento pede o motivo e pergunta se o lanche já foi feito, para saber se o que saiu do estoque volta ou vira perda.

![Fila com os pedidos abertos, o tempo de espera e a situação de cada um](docs/fotos/fila.webp)

**Cozinha.** Fica num tablet, com letra grande e fundo escuro. O que é para tirar do lanche aparece em outra cor. Um som avisa do pedido novo, e "Pronto" avisa o balcão.

![Tela da cozinha, escura, com um cartão para cada pedido](docs/fotos/cozinha.webp)

**Caixa.** Abre com o troco da gaveta, registra o que entra e o que sai e, no fechamento, pede a contagem **antes** de mostrar o valor esperado.

![Fechamento de um dia: o que entrou em cada forma, o que devia ter na gaveta, o que foi contado e a palavra Bateu](docs/fotos/caixa.webp)

**Estoque.** Entrada, perda e contagem. O saldo é a soma dos movimentos, e ninguém o edita à mão. Vender um lanche baixa o pão e a carne da receita dele.

![Estoque por categoria, com o que está acabando e o que esgotou](docs/fotos/estoque.webp)

**Produtos.** O cardápio, com preço, custo, receita, adicionais e código de barras. Só o dono vê o custo.

![Lista de produtos por categoria, com preço](docs/fotos/produtos.webp)

**Relatórios.** Quanto vendeu, como pagaram, o que mais saiu, em que hora, quanto ganhou e o que se perdeu, no período que o dono escolher.

![Relatório de trinta dias, com o resumo e as formas de pagamento](docs/fotos/relatorios.webp)

**Cupom.** O do cliente e a via da cozinha, no formato de 80 mm, para ver na tela e imprimir pelo navegador.

![Cupom do cliente, como sairia no papel de 80 mm](docs/fotos/cupom.webp)

**No celular.** A mesma venda, em duas telas: a dos produtos e a do pedido, que é a da foto.

<img src="docs/fotos/venda-celular.webp" alt="O pedido na tela de um celular, com os itens, o total e o botão Receber" width="300">

Há também o cadastro de **clientes**, com endereços e últimos pedidos, e a tela da **loja**, onde o dono cadastra as pessoas em três perfis (dono, atendente e cozinha) e vê quando foi o último backup.

## Experimentar no seu computador

O caminho é pelo Docker: fora ele e o git, que baixa o projeto, não há mais nada a instalar. No fim, você terá a loja das fotos, com um mês de vendas, e entra sem senha. Só foi testado em Linux.

**1. Instale o Docker**, na versão 25 ou mais nova, pela [página oficial](https://docs.docker.com/engine/install/), e o **git**, se `git --version` disser que ele falta ([como instalar](https://git-scm.com/downloads/linux)). Deixe 5 GB livres no disco; ligado, o sistema usa cerca de 110 MB de memória. Depois rode, uma vez só:

```bash
sudo systemctl enable --now docker    # liga o Docker agora e sempre que o computador ligar
sudo usermod -aG docker "$USER"       # deixa o seu usuário usar o Docker
```

Saia da sua conta no computador e entre de novo, para o segundo comando valer. Para conferir, `docker info` mostra uma lista de informações, e não um erro de permissão.

**2. Baixe o projeto** e entre na pasta dele:

```bash
git clone https://github.com/GuilhermeFer29/pdv.git
cd pdv
```

**3. Suba a loja de demonstração:**

```bash
DEMONSTRACAO=sim PORTA=8090 ./instalar.sh
```

Na primeira vez leva alguns minutos, e passam muitas linhas na tela: ele monta o sistema, cria o banco e inventa o mês de vendas. Deu certo quando aparecem, no fim, linhas parecidas com estas. Depois delas vêm só o endereço para os outros aparelhos e a pasta dos backups:

```text
A Lanchonete Modelo de demonstração foi criada. Na tela de entrar, escolha um dos três perfis: não há senha.

Pronto, o sistema está no ar.
  Neste computador: http://localhost:8090
```

**4. Abra http://localhost:8090** e toque em "Ver como dono", que vê todas as telas. Uma faixa no topo lembra que os dados são inventados.

**5. Experimente o caminho de um pedido.** Em **Venda**, toque num lanche e depois nele de novo, no pedido à direita, para pôr um adicional. Toque em "Receber" e escolha a forma. Abra **Cozinha** e toque em "Pronto". Volte à **Fila** e entregue. Em **Relatórios**, a venda já entrou na conta de hoje.

Se algo der errado:

| O que aparece | O que fazer |
|---|---|
| "Falta o Docker neste computador" | Volte ao passo 1 |
| "O Docker está instalado, mas não respondeu" | Rode os dois comandos do passo 1, saia da conta e entre de novo |
| "A porta 8090 já é usada por outro programa" | Escolha outro número, como `DEMONSTRACAO=sim PORTA=8091 ./instalar.sh`, e use-o também no endereço |
| "Não foi possível montar o sistema" | Quase sempre é a internet. Confira e rode o mesmo comando de novo |
| "Já há dados de uma instalação neste computador" | Você já subiu a demonstração em outra pasta. Rode o comando nela ou, se ela não existe mais, suba outra ao lado: `COMPOSE_PROJECT_NAME=pdv-demonstracao2 DEMONSTRACAO=sim PORTA=8091 ./instalar.sh` |
| A página não abre | `docker compose -p pdv-demonstracao logs --tail 50 sistema` mostra o motivo |

Qualquer aparelho da mesma rede abre a demonstração, sem senha. Para desligar, rode `docker compose -p pdv-demonstracao stop`; para ligar de novo, repita o comando do passo 3. Dias depois, este apaga o que foi mexido e traz as vendas para hoje:

```bash
docker compose -p pdv-demonstracao exec sistema python -m scripts.voltar_ao_inicio
```

### Sem montar a imagem

Para quem já vai mexer no código. O banco continua no Docker, mas a API e o site rodam direto na máquina, que precisa também do uv e do Node.js. Instale o que [Desenvolver](#desenvolver) pede, faça os passos 1 e 2 de lá e depois:

```bash
docker exec pdv-db createdb -U pdv pdv_demonstracao    # só na primeira vez
(cd frontend && npm install && npm run build)
(    # os parênteses: fora deles, este terminal continua com o banco de sempre
  export DEMONSTRACAO=sim DATABASE_URL=postgresql+asyncpg://pdv:pdv-local@127.0.0.1:55433/pdv_demonstracao PASTA_DO_SITE="$PWD/frontend/dist"
  cd backend && uv run alembic upgrade head && uv run python -m scripts.semear --demonstracao && uv run uvicorn app.main:app --port 8048
)
```

Deu certo quando aparece `Uvicorn running on http://127.0.0.1:8048`: é esse o endereço. Ctrl+C desliga.

## Instalar numa loja

O mesmo `./instalar.sh`, sem o `DEMONSTRACAO=sim`, põe no ar uma loja de verdade, com os dados dela, e faz um backup por dia. O sistema fica em **um** computador da loja, e o tablet da cozinha e os outros aparelhos abrem o endereço dele. Para vender assim, não precisa de internet.

O [manual de instalação](docs/instalar.md) foi escrito para quem não programa: instalar, ligar o tablet, atualizar, trazer um backup de volta e o que fazer em cada erro. Pôr num servidor na internet também está lá, mas ainda não foi testado num servidor de verdade.

## Desenvolver

Precisa de Docker, só para o banco, de [uv](https://docs.astral.sh/uv/), que cuida do Python, e de Node.js com npm (a versão usada aqui é a 24). Rode tudo a partir da pasta do projeto.

**1. Ligue o banco.** Deu certo quando aparece `Container pdv-db Healthy`:

```bash
docker compose up -d --wait postgres
```

**2. Crie a configuração**, com um segredo sorteado para assinar as sessões. Ela fica em `backend/.env`, que nunca entra no repositório:

```bash
cp -n backend/.env.example backend/.env
sed -i "s/^JWT_SECRET=$/JWT_SECRET=$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')/" backend/.env
```

**3. Crie as tabelas e a loja de exemplo.** O segundo comando pede uma senha e, no fim, mostra os três e-mails de entrada:

```bash
(cd backend && uv run alembic upgrade head)
(cd backend && IFS= read -rsp "Escolha uma senha de 8 letras ou mais: " SENHA_INICIAL && echo && export SENHA_INICIAL && uv run python -m scripts.semear)
```

Assim a senha não aparece na tela nem fica em arquivo. Se preferir, escreva a `SENHA_INICIAL` no `backend/.env`, rode só `(cd backend && uv run python -m scripts.semear)` e depois apague a linha.

**4. Ligue a API** e, em outro terminal, **o site**:

```bash
(cd backend && uv run uvicorn app.main:app --reload)
```

```bash
(cd frontend && npm install && npm run dev)
```

O site abre em http://localhost:5173, e a API responde em http://127.0.0.1:8000/api/saude. Sempre que baixar código novo, rode de novo o `alembic upgrade head`.

Mudar uma tabela, trocar uma senha esquecida (`scripts.nova_senha`) e refazer as fotos: [docs/desenvolver.md](docs/desenvolver.md). Onde fica cada coisa: [o guia do código](.agents/skills/where-code-goes/SKILL.md). As cores, letras e medidas saem todas do [DESIGN.md](DESIGN.md).

## Testar

```bash
(cd backend && uv run pytest)
(cd frontend && npm test && npx playwright test)
```

Precisam do banco no ar. Os da API usam um banco só deles, `pdv_teste`. Os de tela usam o Chromium de `/usr/bin/chromium-browser`, e conferem também o contraste, o tamanho do que se toca e o uso só com o teclado.

```bash
(cd frontend && npm run test:completo)
```

Este é um dia inteiro da loja contra a API de verdade, do cadastro ao relatório: uma vez só com o dedo e outra só com o teclado. Fica fora dos comandos de cima porque monta o site e sobe a API, numa porta livre e num banco só dele, `pdv_teste_completo`. Outro banco vai em `PDV_TEST_DB`, sempre com o nome começando em `pdv_teste`. Nada é apagado: cada rodada cria as suas lojas.

## Como é por dentro

```text
Navegador: balcão, tablet da cozinha, celular
   as telas mostram                               frontend/src/pages
        │
        │  pedem e enviam por HTTP, em /api
        ▼
API em FastAPI
   as rotas recebem e respondem                   backend/app/routers
   os serviços decidem: preço, estoque, caixa     backend/app/services
   os modelos carregam e guardam                  backend/app/models
        │
        ▼
PostgreSQL: um banco só, com os dados de cada loja separados
```

A regra é uma direção só: **telas mostram, serviços decidem, dados carregam**. A tela soma o pedido para mostrar, mas o preço e o total que valem são os que o serviço calcula. E toda consulta começa pela loja de quem entrou, num lugar só do código, para uma loja nunca ver a outra. Na loja instalada, a própria API entrega o site, e tudo mora no mesmo endereço.

## Decisões e o porquê

- **Dinheiro em centavos inteiros, e quantidade em milésimos inteiros.** O navegador não tem número decimal exato: nele, 0,1 + 0,2 não dá 0,3. Com inteiros, a soma da tela é igual à do banco, e o caixa fecha.
- **O pedido não se repete quando a rede falha.** Cada pedido nasce com um identificador criado no próprio aparelho. Se a resposta se perde e a pessoa toca de novo, a API reconhece o pedido e devolve o que já existe, em vez de mandar o lanche duas vezes para a cozinha.
- **Venda e estoque na mesma transação.** Ou entram o pedido e a baixa de cada ingrediente, ou não entra nada. Se dois aparelhos vendem a última lata ao mesmo tempo, um consegue e o outro recebe a recusa.
- **Cancelar um pedido pago pede a senha do dono.** O atendente cancela sozinho só o que ainda não foi pago. Sem isso, daria para receber em dinheiro, cancelar o pedido e ficar com o valor. O motivo, quem cancelou e quem autorizou ficam guardados.

## Como foi construído

Dirigi agentes de IA na escrita do código, num processo em que nada entra sem prova. O método é o do playbook "Como construir uma fábrica de software", de **Shubh Jain** (edição 2027), adaptado a este projeto:

1. **Ordem.** Cada função começa num texto curto: quem sofre, como é hoje, o que se quer, como se prova e o que não fazer. Estão em [orders/](orders).
2. **Prova.** O teste precisa falhar no código antigo e passar no novo. Quem confere é um script, o [factory/prove.sh](factory/prove.sh), que depois roda todos os outros testes.
3. **Revisão.** Outro modelo, numa conversa nova, lê a ordem e a mudança. O que mexe em dinheiro, venda, estoque ou acesso só entra com nota 5 de 5. O resultado de cada uma está em [cards/](cards).

As regras completas estão no [AGENTS.md](AGENTS.md), e o plano, no [PLANO.md](PLANO.md).

## O que ele ainda não faz

- **Não emite nota fiscal.** A loja continua emitindo como faz hoje.
- **Não vende sem conexão com o computador onde está instalado.** Dentro da loja, isso é a rede local, e a internet pode cair. Hospedado na internet, sem ela não vende.
- **Não confirma Pix nem conversa com a maquininha.** A pessoa confere e registra.
- **Não foi testado numa impressora de verdade.** O cupom é uma prévia, já no formato de 80 mm.
- **Não recebe pedido por WhatsApp nem por cardápio on-line.** O atendente digita.
- **Não dá desconto.** O preço que vale é o do cadastro.
- **Não tem** fornecedores, compras, balança nem fiado.
- **Não foi testado** no Windows nem no Mac.

Os defeitos pequenos já conhecidos estão em [docs/ajustes-finais.md](docs/ajustes-finais.md).

## Licença

O código está aqui para leitura. Para usar, fale comigo. O contato é pelo meu perfil no [GitHub](https://github.com/GuilhermeFer29).

O que é de outras pessoas continua com a licença delas: as fontes [Rethink Sans](frontend/public/fonts/OFL-rethinksans.txt) e [Chivo Mono](frontend/public/fonts/OFL-chivomono.txt), as duas pela OFL, e a referência de design [Botanical Grocer Ledger](docs/licencas/botanical-grocer-ledger.txt), pela MIT. Algumas ideias vieram do [Sis-Pdv-Controle-Estoque](https://github.com/HEITORHOG1/Sis-Pdv-Controle-Estoque), sem código copiado.
