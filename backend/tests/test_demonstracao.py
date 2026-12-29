"""A loja de demonstração: o mês inventado, a entrada com um toque, a volta ao início e a recusa de tudo isso numa loja de verdade."""
import asyncio
import json
import re
import subprocess
import sys
from datetime import UTC, date, datetime
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from app import database as app_database
from app.main import create_app
from app.models import CashMovement, CashRegister, Customer, Order, OrderItem, OrderStep, Payment, Perfil, RefusedLogin, StockMovement, Store, User
from app.services.caixa import _na_gaveta, _somar
from app.services.demonstracao import FRASE, LIMITE_DE_ENTRADAS, _entradas
from app.services.pedidos import BRASILIA
from scripts.semear import Recusa, semear_demonstracao
from scripts.voltar_ao_inicio import voltar_ao_inicio
from tests.ajudas import Acesso, cancelar, enviar, fechar, gravar, guardado, lancar, montar_lanchonete, ver
from tests.test_instalacao import DOCKER, RAIZ, chamadas, configurar, criar_loja, fingir, oficina, rodar  # noqa: F401  As peças que já trocam a configuração e rodam os scripts.
from tests.test_semear import BACKEND, semear, tudo

NAO_EXISTE = (404, {"detail": "Not Found"})
FOTO = RAIZ / "frontend/tests/telas/demonstracao.json"


@pytest.fixture
def relogio(monkeypatch):
    """Para o relógio de tudo o que o sistema grava, no horário de Brasília."""
    return lambda momento: monkeypatch.setattr("app.models.base.datetime", SimpleNamespace(now=lambda _: datetime.fromisoformat(f"{momento}-03:00").astimezone(UTC)))


@pytest.fixture
async def ligar(client, configurar, relogio, monkeypatch):  # noqa: F811
    """Cria a demonstração naquele momento e devolve a API dela. Dois dias bastam para quase tudo."""
    async def criar(momento: str = "2026-12-29T20:30", dias: int = 2) -> AsyncClient:
        relogio(momento)
        monkeypatch.setattr("scripts.movimento.DIAS", dias)
        configurar(demonstracao="sim")
        await semear_demonstracao()
        return AsyncClient(transport=ASGITransport(app=create_app()), base_url="http://teste")

    _entradas.clear()
    yield criar
    # As tabelas são as mesmas na rodada inteira, e a marca mora numa delas.
    async with app_database.async_session_maker() as session:
        await session.exec(text("COMMENT ON TABLE lojas IS NULL"))
        await session.commit()


async def entrar(http, perfil: Perfil = Perfil.DONO) -> Acesso:
    sessao = (await http.post("/api/demonstracao/entrar", json={"perfil": perfil})).json()
    return Acesso(loja_id=0, usuario_id=0, email="", cabecalho={"Authorization": f"Bearer {sessao['token']}"}, nome=sessao["nome"])


def comando(modulo: str, *argumentos: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([sys.executable, "-m", modulo, *argumentos], cwd=BACKEND, capture_output=True, text=True)


async def test_sem_a_configuracao_ou_com_um_valor_estranho_nada_responde_nem_no_banco_da_demonstracao(ligar, configurar, client):  # noqa: F811
    demonstracao = await ligar()
    assert "demonstracao = 'sim'" in (await demonstracao.get("/demonstracao.js")).text
    dono = await entrar(demonstracao)
    # O `client` é a API de sempre, montada sem a variável.
    for valor in (None, "", "nao", "Sim", "SIM", "1", "true", "on", " sim", "sim,"):
        configurar(demonstracao=valor or "")
        http = AsyncClient(transport=ASGITransport(app=create_app()), base_url="http://teste") if valor is not None else client
        for metodo, endereco in (("POST", "/api/demonstracao/entrar"), ("GET", "/api/demonstracao/entrar"), ("GET", "/demonstracao.js"), ("POST", "/api/nada")):
            resposta = await http.request(metodo, endereco, json={"perfil": "dono"})
            assert (resposta.status_code, resposta.json()) == NAO_EXISTE, (valor, endereco)
        assert (await http.put("/api/loja", json={"nome": "Lanchonete Modelo", "minutos_atraso": 15}, headers=dono.cabecalho)).status_code == 200
        for chamada in (semear_demonstracao, voltar_ao_inicio):
            with pytest.raises(Recusa, match="DEMONSTRACAO=sim"):
                await chamada()


async def test_numa_loja_de_verdade_a_configuracao_sozinha_nao_liga_nada_e_nada_e_apagado(client, dono, configurar):  # noqa: F811
    configurar(demonstracao="sim")
    await montar_lanchonete(client, dono)
    antes = await tudo()
    http = AsyncClient(transport=ASGITransport(app=create_app()), base_url="http://teste")

    entrada, aviso = await http.post("/api/demonstracao/entrar", json={"perfil": "dono"}), await http.get("/demonstracao.js")
    recusas = [comando("scripts.voltar_ao_inicio"), comando("scripts.semear", "--demonstracao")]

    assert (entrada.status_code, entrada.json()) == NAO_EXISTE and aviso.text == ""
    assert all(rodada.returncode != 0 and "Nada foi" in rodada.stderr and "Traceback" not in rodada.stderr for rodada in recusas), recusas
    assert await tudo() == antes
    assert (await http.put("/api/loja", json={"nome": "Outro nome", "minutos_atraso": 9}, headers=dono.cabecalho)).status_code == 200


async def test_o_comando_cria_a_demonstracao_uma_vez_e_ela_nao_divide_o_banco_com_outra_loja(ligar, configurar):  # noqa: F811
    configurar(demonstracao="sim")
    primeira = comando("scripts.semear", "--demonstracao")
    assert primeira.returncode == 0 and "Lanchonete Modelo" in primeira.stdout, primeira.stderr
    antes = await tudo()

    segunda, comum, verdadeira = comando("scripts.semear", "--demonstracao"), semear(), criar_loja("Outra", "Bia", "bia@outra.example", "senha-da-bia", "senha-da-bia")

    assert segunda.returncode == 0 and "já existe" in segunda.stdout
    assert comum.returncode != 0 and verdadeira.returncode != 0 and "demonstração" in verdadeira.stderr
    configurar(demonstracao="nao")
    assert "demonstração" in criar_loja("Outra", "Bia", "bia@outra.example", "senha-da-bia", "senha-da-bia").stderr
    assert await tudo() == antes
    configurar(demonstracao="sim")
    volta = comando("scripts.voltar_ao_inicio")
    assert volta.returncode == 0 and "voltou ao início" in volta.stdout and [loja["id"] for loja in await guardado(Store)] == [2], volta.stderr


async def test_o_mes_tem_cara_de_verdade_e_e_sempre_o_mesmo(ligar):
    http = await ligar(dias=30)
    dono = await entrar(http)
    mes = await ver(http, dono, "relatorios?de=2026-11-30&ate=2026-12-29")

    # A foto da tela usa estes números: um gerador que muda, ou que sorteia de outro jeito a cada vez, aparece aqui.
    assert mes == json.loads(FOTO.read_text())
    horas = {linha["hora"]: linha["pedidos"] for linha in mes["horas"]}
    assert min(horas[12], horas[19]) > 2 * max(horas[10], horas[15], horas[16])
    # Das duas semanas de 14 a 27 de dezembro, o sábado ou domingo mais fraco vende mais que o melhor dia de segunda a quinta.
    por_dia = {dia: (await ver(http, dono, f"relatorios?de=2026-12-{dia}&ate=2026-12-{dia}"))["resumo"]["pedidos"] for dia in range(14, 28)}
    assert min(por_dia[dia] for dia in (19, 20, 26, 27)) > max(por_dia[dia] for dia in (14, 15, 16, 17, 21, 22, 23, 24))
    assert all(tipo["pedidos"] > 200 for tipo in mes["tipos"]) and all(forma["recebido_centavos"] > 500_000 for forma in mes["formas"])
    assert mes["resumo"]["taxas_de_entrega_centavos"] > 0 and mes["recebido"]["devolvido_centavos"] > 0 and mes["perdas"]
    assert 0.01 < len(mes["cancelamentos"]) / mes["resumo"]["pedidos"] < 0.05 and mes["sem_custo"] == []
    caixas = await ver(http, dono, "caixas")
    diferencas = [caixa["diferenca_centavos"] for caixa in caixas]
    assert len(caixas) == 30 and diferencas.count(0) > 15 and min(diferencas) < 0 < max(diferencas) and max(map(abs, diferencas)) <= 1000


async def test_tudo_fecha_pelas_contas_do_relatorio_do_caixa_e_do_estoque(ligar):
    http = await ligar(dias=7)
    dono = await entrar(http)
    contas = await ver(http, dono, "relatorios?de=2026-12-22&ate=2026-12-29")
    somar = lambda linhas, campo: sum(linha[campo] for linha in linhas)  # noqa: E731

    vendido = somar(contas["produtos"], "vendido_centavos") + somar(contas["adicionais"], "vendido_centavos") + contas["resumo"]["taxas_de_entrega_centavos"]
    assert contas["resumo"]["vendido_centavos"] == vendido == somar(contas["tipos"], "vendido_centavos") == somar(contas["horas"], "vendido_centavos")
    # Todo pedido, pelas contas que a API faz de novo com os itens e as partes dele.
    pedidos = [pedido for dia in range(22, 30) for pedido in await ver(http, dono, f"pedidos?dia=2026-12-{dia}")]
    for pedido in pedidos:
        assert pedido["total_centavos"] == somar(pedido["itens"], "total_centavos") + pedido["taxa_de_entrega_centavos"]
        assert somar(pedido["pagamentos"], "valor_centavos") == (pedido["total_centavos"] if pedido["pagamento"] == "pago" else 0)
        assert (pedido["tipo"] == "entrega") is bool(pedido["endereco"]) is (pedido["taxa_de_entrega_centavos"] > 0)
    assert contas["resumo"]["vendido_centavos"] + contas["resumo"]["cancelado_centavos"] == somar(pedidos, "total_centavos")
    # Cada caixa, pela soma que a regra do fechamento faz: o que ela diz agora é o que ficou guardado.
    async with app_database.async_session_maker() as session:
        caixas = [await session.get(CashRegister, caixa["id"]) for caixa in await guardado(CashRegister)]
        totais = [await _somar(session, caixa) for caixa in caixas]
    for caixa, total in zip(caixas[:-1], totais, strict=False):
        assert (caixa.esperado_centavos, caixa.dinheiro_centavos, caixa.pix_centavos, caixa.sangrias_centavos) == (_na_gaveta(caixa, total), total["dinheiro"], total["pix"], total["sangria"])
        assert caixa.contado_centavos >= 0 and caixa.pedidos_a_receber == 0
    assert contas["recebido"]["recebido_centavos"] == sum(total[forma] for total in totais for forma in ("dinheiro", "pix", "debito", "credito"))
    # O estoque: a bebida vendida saiu do livro, e nenhum saldo ficou negativo em momento nenhum.
    movimentos, bebidas = await guardado(StockMovement), {produto["id"] for produto in await ver(http, dono, "produtos") if produto["controla_estoque"] and produto["vendavel"]}
    vendas = sorted((linha["pedido_id"], linha["produto_id"], -linha["quantidade"]) for linha in movimentos if linha["tipo"] == "venda")
    assert vendas == sorted((item["pedido_id"], item["produto_id"], item["unidades"] * 1000) for item in await guardado(OrderItem) if item["produto_id"] in bebidas)
    saldos = dict.fromkeys((linha["produto_id"] for linha in movimentos), 0)
    for linha in sorted(movimentos, key=lambda linha: (linha["criado_em"], linha["id"])):
        saldos[linha["produto_id"]] += linha["quantidade"]
        assert saldos[linha["produto_id"]] >= 0


@pytest.mark.parametrize("momento", ["2026-12-29T00:10", "2026-12-29T02:00", "2026-12-29T09:00", "2026-12-29T12:40", "2026-12-29T23:50"])
async def test_a_qualquer_hora_ha_um_caixa_aberto_e_uma_fila_de_agora_e_nada_do_futuro(ligar, momento):
    http = await ligar(momento)
    dono, instante = await entrar(http), datetime.fromisoformat(f"{momento}-03:00")

    fila = await ver(http, dono, "fila")
    assert {(pedido["preparo"], pedido["atrasado"]) for pedido in fila} == {("pronto", False), ("na_fila", True), ("na_fila", False)} and max(pedido["minutos"] for pedido in fila) < 30
    assert datetime.fromisoformat((await ver(http, dono, "caixa"))["aberto_em"]) < instante
    for tabela in (Order, OrderStep, Payment, StockMovement, CashMovement):
        assert max(linha["criado_em"] for linha in await guardado(tabela)) <= instante
    # Os números de cada dia começam no 1 e não pulam, e a loja só vende com um caixa aberto.
    pedidos, caixas = await guardado(Order), await guardado(CashRegister)
    for dia in {pedido["dia"] for pedido in pedidos}:
        do_dia = [pedido for pedido in pedidos if pedido["dia"] == dia]
        assert [pedido["numero"] for pedido in do_dia] == list(range(1, len(do_dia) + 1)) and all(pedido["criado_em"].astimezone(BRASILIA).date() == dia for pedido in do_dia)
    assert all(any(caixa["aberto_em"] <= pedido["criado_em"] <= (caixa["fechado_em"] or instante) for caixa in caixas) for pedido in pedidos)
    assert all(antes["fechado_em"] < depois["aberto_em"] for antes, depois in zip(caixas, caixas[1:], strict=False))
    assert {"acabando", "esgotado", "ok"} == {produto["situacao"] for produto in await ver(http, dono, "produtos")}


async def test_nenhum_nome_telefone_ou_email_e_de_alguem(ligar):
    await ligar()
    clientes, usuarios, pedidos = await guardado(Customer), await guardado(User), await guardado(Order)

    # O DDD 29 não existe, e o final `.example` é reservado.
    assert {pessoa["telefone"][:2] for pessoa in [*clientes, *pedidos] if pessoa["telefone"]} == {"29"} and all(usuario["email"].endswith("@demonstracao.example") for usuario in usuarios)
    # Um nome sozinho não é de ninguém; com sobrenome, ele é de árvore. No endereço falta a cidade.
    assert all(re.fullmatch(r"[A-ZÍ]\w+|\w+ \w{4,}ei[ro][ao]?|(Oficina|Salão) .+", pessoa["nome"]) for pessoa in [*clientes, *usuarios, *pedidos] if pessoa["nome"])
    assert {pedido["endereco"]["bairro"] for pedido in pedidos if pedido["endereco"]} == {"Centro", "Jardim das Frutas", "Vila do Pomar"}


async def test_cada_perfil_entra_com_um_toque_sem_senha_nenhuma_e_so_como_uma_pessoa_da_demonstracao(ligar):
    http = await ligar()
    for perfil in Perfil:
        resposta = await http.post("/api/demonstracao/entrar", json={"perfil": perfil})
        assert resposta.status_code == 200 and set(resposta.json()) == {"nome", "perfil", "loja", "token"}
        assert await ver(http, await entrar(http, perfil), "eu") == {"nome": resposta.json()["nome"], "perfil": perfil, "loja": "Lanchonete Modelo"}
    for corpo in ({}, {"perfil": "gerente"}, {"perfil": "dono", "email": "bia@outra.example"}, {"perfil": None}):
        assert (await http.post("/api/demonstracao/entrar", json=corpo)).status_code == 422


async def test_muita_gente_entra_no_mesmo_minuto_e_quem_passa_do_limite_le_quanto_esperar(ligar, relogio):
    http = await ligar()
    entradas = [(await http.post("/api/demonstracao/entrar", json={"perfil": "dono"})).status_code for _ in range(LIMITE_DE_ENTRADAS)]
    assert set(entradas) == {200} and LIMITE_DE_ENTRADAS >= 60
    relogio("2026-12-29T20:30:50")
    recusada = await http.post("/api/demonstracao/entrar", json={"perfil": "dono"})
    assert (recusada.status_code, recusada.headers["retry-after"]) == (429, "10") and "10 segundos" in recusada.json()["detail"]
    relogio("2026-12-29T20:31")
    assert (await http.post("/api/demonstracao/entrar", json={"perfil": "dono"})).status_code == 200
    # Nada de quem visitou é guardado.
    assert await guardado(RefusedLogin) == []


async def test_ninguem_muda_a_loja_as_pessoas_nem_as_senhas_e_a_frase_diz_por_que(ligar):
    http = await ligar()
    dono, antes = await entrar(http), await tudo()
    rotas = {(metodo.upper(), re.sub(r"\{.*?\}", "2", caminho)) for caminho, metodos in http._transport.app.openapi()["paths"].items() for metodo in metodos if metodo != "get" and re.match("/api/(loja|usuarios|eu)", caminho)}
    assert {("PUT", "/api/loja"), ("POST", "/api/usuarios"), ("POST", "/api/usuarios/2/desativar")} <= rotas
    # Também as que vierem depois, como as da senha: uma rota destas sem a trava aparece aqui.
    for metodo, rota in rotas:
        resposta = await http.request(metodo, rota, json={}, headers=dono.cabecalho)
        assert (resposta.status_code, resposta.json()) == (403, {"detail": FRASE}), rota
        assert (await http.request(metodo, rota, json={})).status_code == 401
    assert await tudo() == antes


async def test_a_volta_desfaz_o_que_os_visitantes_fizeram_termina_as_sessoes_e_traz_o_movimento_para_hoje(ligar, relogio):
    http = await ligar()
    dono, listas = await entrar(http), ("clientes", "categorias", "fila", "estoque/saldos", "caixas")
    sem_numero = lambda linhas: [{campo: valor for campo, valor in linha.items() if campo not in ("id", "produto_id", "categoria_id")} for linha in linhas]  # noqa: E731
    antes = [sem_numero(await ver(http, dono, lista)) for lista in listas]
    produto, pedido = (await ver(http, dono, "produtos"))[0], (await ver(http, dono, "fila"))[0]
    mudancas = [await gravar(http, dono, f"produtos/{produto['id']}", **produto | {"nome": "Rabisco"}), await gravar(http, dono, "clientes", nome="Rabisco"), await gravar(http, dono, "categorias", nome="Rabisco")]
    mudancas += [await cancelar(http, dono, pedido["id"]), await lancar(http, dono, "entradas", next(cada for cada in await ver(http, dono, "produtos") if cada["controla_estoque"])), await fechar(http, dono, 100)]
    assert [mudanca.status_code for mudanca in mudancas] == [200, 201, 201, 200, 201, 200]

    assert "voltou ao início" in await voltar_ao_inicio()

    # A sessão de antes termina com calma, na tela de entrar, e não vira a de outra pessoa.
    assert (await http.get("/api/eu", headers=dono.cabecalho)).status_code == 401
    de_volta = await entrar(http)
    assert [sem_numero(await ver(http, de_volta, lista)) for lista in listas] == antes and "Rabisco" not in str(await tudo())
    assert len(await guardado(Store)) == 1 and (await ver(http, de_volta, "caixa")) is not None
    # Dias depois, a fila que ficou velha volta a ser de agora. Quem chama no meio espera, e nenhuma chamada cai.
    relogio("2027-01-08T13:00")
    assert min(pedido["minutos"] for pedido in await ver(http, de_volta, "fila")) > 10_000
    for _ in range(3):
        volta = asyncio.create_task(voltar_ao_inicio())
        while not volta.done():
            await asyncio.sleep(0.05)
            respostas = await asyncio.gather(http.get("/api/fila", headers=de_volta.cabecalho), enviar(http, de_volta, "caixa/abrir", fundo_centavos=0), *[http.post("/api/demonstracao/entrar", json={"perfil": "dono"}) for _ in range(3)])
            assert {resposta.status_code for resposta in respostas} <= {200, 401, 409, 503}
    assert max(pedido["minutos"] for pedido in await ver(http, await entrar(http), "fila")) < 30 and max(pedido["dia"] for pedido in await guardado(Order)) == date(2027, 1, 8)


async def test_com_outra_loja_no_banco_ou_uma_falha_no_meio_a_demonstracao_fica_como_estava(ligar):
    http = await ligar()
    antes = await tudo()
    async with app_database.async_session_maker() as session:
        await session.exec(text("ALTER TABLE pagamentos ADD CONSTRAINT falha CHECK (id % 100 <> 7) NOT VALID"))
        await session.commit()
    try:
        with pytest.raises(Exception, match="falha"):
            await voltar_ao_inicio()
        assert await tudo() == antes and (await ver(http, await entrar(http), "caixa")) is not None
    finally:
        async with app_database.async_session_maker() as session:
            await session.exec(text("ALTER TABLE pagamentos DROP CONSTRAINT falha"))
            session.add(Store(nome="Mercearia de verdade"))
            await session.commit()
    com_outra = await tudo()
    with pytest.raises(Recusa, match="Nada foi apagado"):
        await voltar_ao_inicio()
    assert await tudo() == com_outra


def test_instalada_com_a_variavel_nasce_a_demonstracao_e_a_loja_que_ja_existe_continua_de_verdade(oficina):  # noqa: F811
    fingir(oficina, "docker", f'[[ -z "${{DEMONSTRACAO-}}" || "$*" != *--env-file* ]] || touch "$HOME/vazou"\n{DOCKER}')
    passos = ("180 sistema", "semear --demonstracao", "criar_loja", "voltar_ao_inicio")

    comum = rodar(oficina, "instalar.sh", entrada="s\n", PORTA="18099")
    assert comum.returncode == 0 and chamadas(oficina, *passos) == ["180 sistema", "criar_loja"], comum.stderr
    # O que vem junto do comando não transforma uma loja que já está instalada, nem chega ao Compose, que daria razão a ele.
    assert rodar(oficina, "instalar.sh", DEMONSTRACAO="sim").returncode == 0 and chamadas(oficina, *passos) == ["180 sistema"] and not (oficina / "vazou").exists()
    for arquivo in ("instalacao.env", "instalado", "loja"):
        (oficina / arquivo).unlink()
    demonstracao = rodar(oficina, "instalar.sh", DEMONSTRACAO="sim", PORTA="18099")
    assert demonstracao.returncode == 0 and chamadas(oficina, *passos) == ["180 sistema", "semear --demonstracao"], demonstracao.stderr
    assert {"DEMONSTRACAO=sim", "COMPOSE_PROJECT_NAME=pdv-demonstracao"} <= set((oficina / "instalacao.env").read_text().splitlines())
    # Num banco que tem uma loja de verdade o comando se recusa, e a instalação diz isso.
    assert "não foi criada" in rodar(oficina, "instalar.sh", FALHA="semear --demonstracao").stderr
    # A configuração chega ao sistema, e nada volta ao início sozinho.
    servicos = (RAIZ / "docker-compose.instalacao.yml").read_text()
    assert "DEMONSTRACAO: ${DEMONSTRACAO:-}" in servicos and "voltar_ao_inicio" not in servicos
