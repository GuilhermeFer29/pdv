"""Um dia de 100 pedidos, feito só pela API, como as telas fariam: no fim, o caixa, o estoque, o relatório e os números do dia fecham sem diferença.

As contas esperadas são feitas aqui, com o que foi enviado e as regras escritas nas ordens, e nunca com funções de `app/`: se as duas errassem igual, o teste não serviria.
O dia é sorteado inteiro antes de começar, com semente fixa, e anda em rodadas de até cinco pedidos ao mesmo tempo. Tudo é conferido a cada pedido e a cada rodada: a falha diz onde a conta se separou.
Dinheiro em centavos, estoque em milésimos.
"""
import asyncio
from collections import Counter, defaultdict
from collections.abc import Coroutine
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta, timezone
from random import Random
from types import SimpleNamespace
from uuid import uuid4

from tests.ajudas import ENDERECO, SENHA, Acesso, cancelar, enviar, fechar, gravar, lancar, pagar, pedir, ver

SEMENTE, PEDIDOS, AO_MESMO_TEMPO = 45, 100, 5
ABERTURA = datetime(2026, 3, 10, 11, tzinfo=timezone(timedelta(hours=-3)))
FORMAS, FUNDO, FICA_NA_GAVETA = ("dinheiro", "pix", "debito", "credito"), 20_000, 60_000
MOTIVOS = ("Desistiu", "Veio errado", "Demorou")


@dataclass(frozen=True)
class Produto:
    """O cadastro como estava na hora da venda: preço, custo, o que uma unidade gasta e, em cada adicional, o preço e o que ele gasta."""

    categoria: str
    preco: int
    custo: int | None
    gasto: dict[str, int]
    adicionais: dict[str, tuple[int, dict[str, int]]] = field(default_factory=dict)


CARDAPIO = {
    "X-bacon": Produto("Lanches", 2200, 900, {"Pão": 1000, "Hambúrguer": 1000, "Bacon": 50, "Alface": 20}, {"Bacon extra": (500, {"Bacon": 50}), "Ovo": (300, {})}),
    "X-salada": Produto("Lanches", 1850, 645, {"Pão": 1000, "Hambúrguer": 1000, "Queijo": 30, "Alface": 30}, {"Queijo extra": (450, {"Queijo": 30}), "Ovo": (300, {})}),
    # A categoria não controla estoque: não sai nada, nem o queijo, que é controlado.
    "Batata frita": Produto("Porções", 2500, 905, {"Batata frita": 1000}, {"Cheddar": (600, {"Queijo": 40})}),
    "Refrigerante": Produto("Bebidas", 700, 320, {"Refrigerante": 1000}, {"Limão": (100, {"Limão": 250})}),
    "Suco": Produto("Bebidas", 999, None, {"Suco": 1000}),
    "Água": Produto("Bebidas", 400, 0, {"Água": 1000}, {"Limão": (100, {"Limão": 250})}),
}
INGREDIENTES = {"Pão": "un", "Hambúrguer": "un", "Queijo": "kg", "Bacon": "kg", "Limão": "un", "Alface": "kg"}
# A alface nunca é contada. A água só entra no livro no meio do dia: até lá, vende sem limite e sem linha.
CONTADOS = {"Pão": 200_000, "Hambúrguer": 200_000, "Queijo": 9000, "Bacon": 12_000, "Limão": 40_000, "Refrigerante": 90_000, "Suco": 90_000}


@dataclass
class Pedido:
    """O que foi sorteado e, depois da linha em branco, o que a conta feita por fora diz dele até agora."""

    posicao: int
    tipo: str
    taxa: int
    itens: list[tuple[str, int, list[str]]]
    # Se paga, se é cancelado e se o lanche chegou a ser feito. O que nem paga nem é cancelado fica a receber.
    destino: tuple[bool, bool, bool]
    na_hora: bool
    reenviado: bool
    # O atendente é quem cancela, com a senha do dono se ele foi pago; sem isso, cancela o próprio dono.
    com_senha: bool
    formas: list[str]
    corrigidas: list[str]
    da_troco: bool
    motivo: str
    # Quantas rodadas depois de entrar ele termina.
    espera: int

    registro: int = 0
    numero: int = 0
    hora: int = 0
    total: int = 0
    vendidos: list[tuple[str, Produto, int, list[str]]] = field(default_factory=list)
    baixa: Counter[str] = field(default_factory=Counter)
    partes: list[tuple] = field(default_factory=list)
    situacao: str = "na_fila"

    def __post_init__(self) -> None:
        self.paga, self.cancela, self.feito = self.destino

    @property
    def onde(self) -> str:
        return f"pedido {self.numero or '?'} do dia, o {self.posicao}º do sorteio ({self.tipo}, {self.itens})"


def sortear(sorte: Random) -> list[Pedido]:
    def espalhar(quantos: dict) -> list:
        """Cada situação um número certo de vezes, em lugares sorteados: outra semente muda o dia, e não o que ele confere."""
        return sorte.sample([situacao for situacao, vezes in quantos.items() for _ in range(vezes)], PEDIDOS)

    def escolher_itens() -> list[tuple[str, int, list[str]]]:
        nomes = sorte.choices(list(CARDAPIO), k=sorte.randint(1, 3))
        return [(nome, sorte.randint(1, 3), sorte.sample(list(CARDAPIO[nome].adicionais), sorte.randint(0, len(CARDAPIO[nome].adicionais)))) for nome in nomes]

    destinos = espalhar({(True, False, True): 72, (False, False, True): 4, (True, True, True): 6, (True, True, False): 6, (False, True, True): 6, (False, True, False): 6})
    tipos, divididos, corrigidos = espalhar({"balcao": 45, "retirada": 25, "entrega": 30}), espalhar({1: 60, 2: 25, 3: 15}), espalhar({0: 78, 1: 12, 2: 10})
    na_hora, reenviados, com_senha, com_troco = [espalhar({True: vezes, False: PEDIDOS - vezes}) for vezes in (60, 20, 70, 60)]
    return [Pedido(
        qual + 1, tipos[qual], sorte.choice((0, 350, 500, 1275)) if tipos[qual] == "entrega" else 0, escolher_itens(), destinos[qual], na_hora[qual], reenviados[qual], com_senha[qual],
        formas=sorte.choices(FORMAS, k=divididos[qual]), corrigidas=sorte.choices(FORMAS, k=corrigidos[qual]), da_troco=com_troco[qual], motivo=sorte.choice(MOTIVOS), espera=sorte.randint(0, 3),
    ) for qual in range(PEDIDOS)]


def dividir(total: int, formas: list[str], da_troco: bool) -> list[tuple]:
    """As partes do pagamento: a forma, o valor e, no dinheiro com troco, o que o cliente entregou, em notas de R$ 50,00."""
    valores = [total // len(formas)] * (len(formas) - 1)
    valores.append(total - sum(valores))
    return [(forma, valor, valor + -valor % 5000) if forma == "dinheiro" and da_troco else (forma, valor, None) for forma, valor in zip(formas, valores, strict=True)]


def conferir(onde: str, o_que: str, visto: object, esperado: object) -> None:
    assert visto == esperado, f"A conta se separou em: {onde}. O que não bate: {o_que}"


async def juntos(*chamadas: Coroutine) -> None:
    """Faz tudo ao mesmo tempo e só então mostra a primeira falha: nenhuma chamada fica para trás."""
    for falha in await asyncio.gather(*chamadas, return_exceptions=True):
        if isinstance(falha, BaseException):
            raise falha


class Dia:
    """O que as telas fazem, e as contas do lado de fora."""

    def __init__(self, client, dono: Acesso) -> None:
        self.client, self.dono, self.cardapio = client, dono, dict(CARDAPIO)
        self.cadastros: dict[str, dict] = {}
        self.pedidos: list[Pedido] = []
        # Só o que foi lançado à mão: o que os pedidos tiraram está em cada um.
        self.lancado: Counter[str] = Counter()
        self.perdido: Counter[tuple[str, str]] = Counter()
        self.caixa: Counter[str] = Counter()
        # O que o livro do estoque ganhou nesta rodada, por número de pedido, e a última linha já conferida.
        self.livro: defaultdict[int | None, Counter[tuple]] = defaultdict(Counter)
        self.ultima_linha = 0

    async def abrir_a_loja(self) -> None:
        self.atendente, self.cozinha = [await self._contratar(perfil) for perfil in ("atendente", "cozinha")]
        self.cliente = (await gravar(self.client, self.dono, "clientes")).json()["id"]
        categorias = {nome: (await gravar(self.client, self.dono, "categorias", nome=nome, controla_estoque=nome != "Porções")).json()["id"] for nome in ("Lanches", "Porções", "Bebidas", "Ingredientes")}
        for nome, unidade in INGREDIENTES.items():
            self.cadastros[nome] = (await gravar(self.client, self.dono, "produtos", nome=nome, unidade=unidade, categoria_id=categorias["Ingredientes"], vendavel=False)).json()
        for nome, produto in CARDAPIO.items():
            composto = {} if nome in produto.gasto else {"tipo": "composto", "receita": self._em_linhas(produto.gasto)}
            adicionais = [{"nome": extra, "preco_centavos": preco, **next(iter(self._em_linhas(gasto)), {})} for extra, (preco, gasto) in produto.adicionais.items()]
            criado = await gravar(self.client, self.dono, "produtos", nome=nome, preco_centavos=produto.preco, custo_centavos=produto.custo, categoria_id=categorias[produto.categoria], adicionais=adicionais, **composto)
            conferir("cadastro", nome, criado.status_code, 201)
            self.cadastros[nome] = criado.json()
        for nome, quantidade in CONTADOS.items():
            await self.contar(nome, quantidade)
        conferir("abertura do caixa", "situação", (await enviar(self.client, self.atendente, "caixa/abrir", fundo_centavos=FUNDO)).status_code, 201)

    async def _contratar(self, perfil: str) -> Acesso:
        pessoa = {"nome": f"{perfil} do dia", "email": f"{perfil}@dia.example", "senha": SENHA}
        await self.client.post("/api/usuarios", json=pessoa | {"perfil": perfil}, headers=self.dono.cabecalho)
        entrada = await self.client.post("/api/entrar", json={"email": pessoa["email"], "senha": SENHA})
        return Acesso(self.dono.loja_id, 0, pessoa["email"], {"Authorization": f"Bearer {entrada.json()['token']}"}, pessoa["nome"])

    def _em_linhas(self, gasto: dict[str, int]) -> list[dict]:
        return [{"ingrediente_id": self.cadastros[nome]["id"], "quantidade": quantidade} for nome, quantidade in gasto.items()]

    # O estoque e o caixa, fora dos pedidos.

    async def contar(self, nome: str, quantidade: int) -> None:
        diferenca = quantidade - self.saldos().get(nome, 0)
        await self._lancar(self.dono, "contagens", "contagem", nome, quantidade, diferenca, "Balanço")

    async def entrar(self, nome: str, quantidade: int) -> None:
        await self._lancar(self.atendente, "entradas", "entrada", nome, quantidade, quantidade, "Compra")

    async def perder(self, nome: str, quantidade: int, motivo: str) -> None:
        self.perdido[nome, motivo] += quantidade
        await self._lancar(self.atendente, "perdas", "perda", nome, quantidade, -quantidade, motivo)

    async def _lancar(self, quem: Acesso, rota: str, tipo: str, nome: str, quantidade: int, muda: int, motivo: str) -> None:
        self.lancado[nome] += muda
        self.livro[None][tipo, nome, muda, motivo] += 1
        feito = await lancar(self.client, quem, rota, self.cadastros[nome], quantidade, motivo=motivo)
        conferir(f"{tipo} de {nome}", "situação e quantidade no livro", (feito.status_code, feito.json().get("quantidade")), (201, muda))

    async def mover(self, tipo: str, valor: int, onde: str, situacao: int = 201) -> None:
        if situacao == 201:
            self.caixa[tipo] += valor
        feito = await enviar(self.client, self.atendente, "caixa/movimentos", identificador=str(uuid4()), tipo=tipo, valor_centavos=valor, motivo="Banco")
        conferir(onde, f"o dinheiro na gaveta, em {tipo} de {valor}", feito.status_code, situacao)

    async def mudar_o_cardapio(self) -> None:
        """O x-bacon fica mais caro, custa mais e leva mais bacon. O que já foi vendido, pago ou não, continua como era."""
        novo = replace(self.cardapio["X-bacon"], preco=2450, custo=1010, gasto=self.cardapio["X-bacon"].gasto | {"Bacon": 65})
        campos = {"preco_centavos": novo.preco, "custo_centavos": novo.custo, "receita": self._em_linhas(novo.gasto)}
        conferir("mudança do cardápio", "situação", (await gravar(self.client, self.dono, f"produtos/{self.cadastros['X-bacon']['id']}", **self.cadastros["X-bacon"] | campos)).status_code, 200)
        self.cardapio["X-bacon"] = novo

    # A vida de um pedido.

    def _somar_venda(self, pedido: Pedido) -> None:
        """O valor é o produto mais os adicionais, vezes as unidades, e a taxa. Baixa só o que já foi contado, e nada numa categoria que não controla."""
        contados = self.saldos().keys()
        pedido.total = pedido.taxa
        for nome, unidades, extras in pedido.itens:
            produto = self.cardapio[nome]
            pedido.vendidos.append((nome, produto, unidades, extras))
            pedido.total += (produto.preco + sum(produto.adicionais[extra][0] for extra in extras)) * unidades
            for gasto in [produto.gasto, *[produto.adicionais[extra][1] for extra in extras]] if produto.categoria != "Porções" else []:
                pedido.baixa.update({item: quantidade * unidades for item, quantidade in gasto.items() if item in contados})

    async def chegar(self, pedido: Pedido, hora: int) -> None:
        self._somar_venda(pedido)
        pedido.hora, da_entrega = hora, {"cliente_id": self.cliente, "endereco": ENDERECO, "taxa_de_entrega_centavos": pedido.taxa} if pedido.tipo == "entrega" else {}
        enviado = pedir(pedido.total, *[(self.cadastros[nome], unidades, {"adicionais": extras}) for nome, unidades, extras in pedido.itens], tipo=pedido.tipo, **da_entrega)
        # A internet piscou, e o aparelho mandou duas vezes.
        respostas = sorted(await asyncio.gather(*[gravar(self.client, self.atendente, **enviado) for _ in range(1 + pedido.reenviado)]), key=lambda resposta: resposta.status_code)
        conferir(pedido.onde, f"situação do registro ({respostas[0].text})", [resposta.status_code for resposta in respostas], [200, 201][1 - pedido.reenviado:])
        criado = respostas[0].json()
        pedido.registro, pedido.numero = criado["id"], criado["numero"]
        conferir(pedido.onde, "o reenvio", respostas[-1].json(), criado)
        conferir(pedido.onde, "total", criado["total_centavos"], pedido.total)
        self.pedidos.append(pedido)
        self.livro[pedido.numero].update(("venda", item, -quantidade, "") for item, quantidade in pedido.baixa.items())
        if pedido.paga and pedido.na_hora:
            await self.receber(pedido)

    async def receber(self, pedido: Pedido) -> None:
        pedido.partes = dividir(pedido.total, pedido.formas, pedido.da_troco)
        # A cozinha termina o lanche enquanto o atendente recebe.
        *pagos, _ = await asyncio.gather(*[pagar(self.client, self.atendente, pedido.registro, *pedido.partes) for _ in range(1 + pedido.reenviado)], self.preparar(pedido))
        conferir(pedido.onde, "situação do pagamento", sorted(resposta.status_code for resposta in pagos), [200, 201][1 - pedido.reenviado:])
        if pedido.corrigidas:
            pedido.partes = dividir(pedido.total, pedido.corrigidas, not pedido.da_troco)
            conferir(pedido.onde, "situação da correção", (await pagar(self.client, self.atendente, pedido.registro, *pedido.partes, metodo="PUT")).status_code, 200)

    async def preparar(self, pedido: Pedido) -> None:
        if pedido.feito and pedido.situacao == "na_fila":
            pedido.situacao = "pronto"
            conferir(pedido.onde, "situação do pronto", (await enviar(self.client, self.cozinha, f"pedidos/{pedido.registro}/pronto")).status_code, 200)

    async def terminar(self, pedido: Pedido) -> None:
        if pedido.paga and not pedido.partes:
            await self.receber(pedido)
        await self.preparar(pedido)
        if not pedido.cancela:
            pedido.situacao = "entregue"
            conferir(pedido.onde, "situação da entrega", (await enviar(self.client, self.atendente, f"pedidos/{pedido.registro}/entregue")).status_code, 200)
            return
        pedido.situacao = "cancelado"
        quem, senha = (self.atendente, {"senha_do_dono": SENHA} if pedido.paga else {}) if pedido.com_senha else (self.dono, {})
        feito = await cancelar(self.client, quem, pedido.registro, pedido.feito, pedido.motivo, **senha)
        conferir(pedido.onde, f"situação do cancelamento ({feito.text})", feito.status_code, 200)
        for tipo, sinal in (("cancelamento", 1), ("perda", -1))[:1 + pedido.feito]:
            self.livro[pedido.numero].update((tipo, item, sinal * quantidade, pedido.motivo) for item, quantidade in pedido.baixa.items())

    async def recusar(self) -> None:
        """O total que mudou e o estoque que não basta: nenhum dos dois entra, nem gasta um número do dia."""
        errado = await gravar(self.client, self.atendente, **pedir(701, (self.cadastros["Refrigerante"], 1)))
        demais = await gravar(self.client, self.atendente, **pedir(999 * 700, (self.cadastros["Refrigerante"], 999)))
        conferir("pedidos que não podem entrar", "situação", [errado.status_code, errado.json().get("total_centavos"), demais.status_code], [409, 700, 409])

    # As contas feitas por fora.

    def saldos(self) -> dict[str, int]:
        """O que foi lançado menos o que saiu nos pedidos. O cancelado sem o lanche feito devolve tudo; com ele feito, o que saiu continua fora."""
        saiu: Counter[str] = Counter()
        for pedido in self.pedidos:
            if pedido.situacao != "cancelado" or pedido.feito:
                saiu.update(pedido.baixa)
        return {nome: quantidade - saiu[nome] for nome, quantidade in self.lancado.items()}

    def dinheiro(self) -> dict[str, tuple[int, int]]:
        """O recebido e o devolvido em cada forma. Só contam as partes que valem, e o cancelado volta inteiro, na forma em que entrou."""
        entrou, voltou = Counter(), Counter()
        for pedido in self.pedidos:
            for forma, valor, _ in pedido.partes:
                entrou[forma] += valor
                voltou[forma] += valor if pedido.situacao == "cancelado" else 0
        return {forma: (entrou[forma], voltou[forma]) for forma in FORMAS}

    def gaveta(self) -> int:
        entrou, voltou = self.dinheiro()["dinheiro"]
        return FUNDO + entrou - voltou + self.caixa["suprimento"] - self.caixa["sangria"]

    def relatorio(self) -> dict[str, object]:
        valem, cancelados = [[pedido for pedido in self.pedidos if (pedido.situacao == "cancelado") is cancelado] for cancelado in (False, True)]
        vendido, tipos, horas, produtos, adicionais, ganho, perdas = sum(pedido.total for pedido in valem), Counter(), Counter(), Counter(), Counter(), Counter(), Counter(self.perdido)
        for pedido in valem:
            tipos.update({(pedido.tipo, "pedidos"): 1, (pedido.tipo, "vendido"): pedido.total})
            horas.update({(pedido.hora, "pedidos"): 1, (pedido.hora, "vendido"): pedido.total})
            for nome, produto, unidades, extras in pedido.vendidos:
                produtos.update({(nome, "unidades"): unidades, (nome, "vendido"): produto.preco * unidades})
                for extra in extras:
                    adicionais.update({(extra, "unidades"): unidades, (extra, "vendido"): produto.adicionais[extra][0] * unidades})
                if produto.custo is not None:
                    ganho.update(vendido=(produto.preco + sum(produto.adicionais[extra][0] for extra in extras)) * unidades, custo=produto.custo * unidades)
        for pedido in cancelados:
            perdas.update({(item, pedido.motivo): quantidade for item, quantidade in pedido.baixa.items() if pedido.feito})
        formas = {forma: (entrou, voltou, entrou - voltou) for forma, (entrou, voltou) in self.dinheiro().items()}
        return {
            # O valor médio vai para o centavo mais perto.
            "resumo": [vendido, len(valem), (2 * vendido + len(valem)) // (2 * len(valem)), sum(pedido.total for pedido in valem if not pedido.partes), sum(pedido.total for pedido in cancelados), sum(pedido.taxa for pedido in valem)],
            "formas": formas, "recebido": tuple(map(sum, zip(*formas.values()))), "tipos": tipos, "horas": horas, "produtos": produtos, "adicionais": adicionais, "perdas": perdas,
            "ganho": [ganho["vendido"], ganho["custo"], ganho["vendido"] - ganho["custo"]], "sem_custo": ["Suco"] if produtos["Suco", "unidades"] else [],
            "cancelamentos": sorted(((pedido.numero, pedido.total, pedido.motivo, (self.atendente if pedido.com_senha else self.dono).nome) for pedido in cancelados), reverse=True),
        }

    # O que a API diz, comparado com elas.

    async def ver_relatorio(self) -> dict[str, object]:
        visto = await ver(self.client, self.dono, f"relatorios?de={ABERTURA.date()}&ate={ABERTURA.date()}")

        def juntar(lista: str, chave: str, *campos: str) -> Counter:
            """Soma as linhas em vez de trocar uma pela outra: a que viesse duas vezes apareceria em dobro."""
            conta: Counter[tuple] = Counter()
            for linha in visto[lista]:
                conta.update({(linha[chave], campo): linha["vendido_centavos" if campo == "vendido" else campo] for campo in campos})
            return conta

        def recebido(linha: dict) -> tuple[int, int, int]:
            return linha["recebido_centavos"], linha["devolvido_centavos"], linha["ficou_centavos"]

        perdas: Counter[tuple[str, str]] = Counter()
        for linha in visto["perdas"]:
            perdas[linha["nome"], linha["motivo"]] += linha["quantidade"]
        return {
            "resumo": list(visto["resumo"].values()), "formas": {linha["forma"]: recebido(linha) for linha in visto["formas"]}, "recebido": recebido(visto["recebido"]),
            "tipos": juntar("tipos", "tipo", "pedidos", "vendido"), "horas": juntar("horas", "hora", "pedidos", "vendido"), "produtos": juntar("produtos", "nome", "unidades", "vendido"), "adicionais": juntar("adicionais", "nome", "unidades", "vendido"),
            "perdas": perdas, "ganho": list((visto["ganho"] or dict.fromkeys(("vendido", "custo", "ganho"), 0)).values()), "sem_custo": visto["sem_custo"],
            "cancelamentos": [(linha["numero"], linha["total_centavos"], linha["motivo"], linha["cancelado_por"]) for linha in visto["cancelamentos"]],
        }

    async def conferir_tudo(self, onde: str) -> None:
        nomes = {cadastro["id"]: nome for nome, cadastro in self.cadastros.items()}
        escrito: defaultdict[int | None, Counter[tuple]] = defaultdict(Counter)
        movimentos = await ver(self.client, self.dono, "estoque/movimentos")
        for linha in movimentos:
            if linha["id"] > self.ultima_linha:
                escrito[linha["pedido_numero"]][linha["tipo"], nomes[linha["produto_id"]], linha["quantidade"], linha["motivo"]] += 1
        # Primeiro cada pedido, que diz mais que a soma.
        por_numero = {pedido.numero: pedido.onde for pedido in self.pedidos}
        for numero in sorted({*self.livro, *escrito}, key=lambda numero: numero or 0):
            conferir(por_numero.get(numero, onde), "linhas no livro do estoque", escrito[numero], self.livro[numero])
        self.livro.clear()
        self.ultima_linha = movimentos[0]["id"]
        for pedido, visto in zip(sorted(self.pedidos, key=lambda pedido: -pedido.numero), await ver(self.client, self.dono, "pedidos"), strict=True):
            # As mesmas partes em outra ordem são o mesmo pagamento.
            partes = Counter((parte["forma"], parte["valor_centavos"], parte["recebido_centavos"], parte["troco_centavos"]) for parte in visto["pagamentos"])
            esperadas = Counter((forma, valor, recebido, None if recebido is None else recebido - valor) for forma, valor, recebido in pedido.partes)
            conferir(pedido.onde, "partes do pagamento", partes, esperadas)
            esperado = [pedido.numero, pedido.total, pedido.taxa, pedido.situacao, "pago" if pedido.partes else "a_receber"]
            conferir(pedido.onde, "o que a lista do dia diz dele", [visto[campo] for campo in ("numero", "total_centavos", "taxa_de_entrega_centavos", "preparo", "pagamento")], esperado)
        saldos = {linha["nome"]: linha["saldo"] for linha in await ver(self.client, self.dono, "estoque/saldos") if linha["situacao"] != "sem_contagem"}
        conferir(onde, "saldo de cada produto", saldos, self.saldos())
        visto, esperado = await self.ver_relatorio(), self.relatorio()
        for parte in esperado:
            conferir(onde, f"{parte} no relatório do dia", visto[parte], esperado[parte])
        abertos, a_receber = [{pedido["numero"] for pedido in await ver(self.client, self.dono, rota)} for rota in ("fila", "pedidos/a-receber")]
        conferir(onde, "fila", abertos, {pedido.numero for pedido in self.pedidos if pedido.situacao in ("na_fila", "pronto")})
        conferir(onde, "pedidos a receber", a_receber, {pedido.numero for pedido in self.pedidos if not pedido.partes and pedido.situacao != "cancelado"})
        # Com o caixa aberto, ninguém diz quanto há na gaveta. Mas um centavo a mais ela recusa, e tudo o que há ela entrega.
        tudo = self.gaveta()
        await self.mover("sangria", tudo + 1, onde, 422)
        await self.mover("sangria", tudo, onde)
        await self.mover("suprimento", tudo, onde)


async def test_um_dia_de_cem_pedidos_fecha_sem_diferenca(client, dono, monkeypatch):
    def acertar_relogio(instante: datetime) -> None:
        monkeypatch.setattr("app.models.base.datetime", SimpleNamespace(now=lambda _: instante.astimezone(UTC)))

    sorte, dia, terminam, rodada = Random(SEMENTE), Dia(client, dono), defaultdict(list), 0
    a_chegar = sortear(sorte)
    acertar_relogio(ABERTURA)
    await dia.abrir_a_loja()

    while a_chegar or terminam:
        rodada += 1
        instante, antes, acabam = ABERTURA + rodada * timedelta(minutes=15), len(dia.pedidos), terminam.pop(rodada, [])
        acertar_relogio(instante)
        chegam = [a_chegar.pop(0) for _ in range(min(sorte.randint(1, AO_MESMO_TEMPO), len(a_chegar)))]
        for pedido in chegam:
            terminam[rodada + 1 + pedido.espera].append(pedido)
        onde = f"rodada {rodada}"
        outros = [dia.entrar(sorte.choice(list(CONTADOS)), sorte.randint(1, 9) * 1000), dia.perder(sorte.choice(list(CONTADOS)), sorte.randint(1, 900), sorte.choice(("Caiu", "Venceu")))]
        outros += [dia.mover("suprimento", 1500, onde), *([dia.mover("sangria", dia.gaveta() - FICA_NA_GAVETA, onde)] if dia.gaveta() > FICA_NA_GAVETA else []), dia.recusar()]
        await juntos(*[dia.chegar(pedido, instante.hour) for pedido in chegam], *[dia.terminar(pedido) for pedido in acabam], *outros)

        onde += f", em que entraram os pedidos {sorted(pedido.numero for pedido in chegam)} e terminaram os pedidos {sorted(pedido.numero for pedido in acabam)}"
        conferir(onde, "os números do dia", sorted(pedido.numero for pedido in chegam), list(range(antes + 1, antes + 1 + len(chegam))))
        # O que muda para todos os pedidos seguintes acontece entre uma rodada e outra: ao mesmo tempo, não daria para saber de fora quem veio antes.
        if diferenca := {6: -2000, 18: 1500}.get(rodada):
            await dia.contar("Refrigerante", dia.saldos()["Refrigerante"] + diferenca)
        if rodada == 9:
            await dia.entrar("Água", 80_000)
        if rodada == 14:
            await dia.mudar_o_cardapio()
        await dia.conferir_tudo(onde)

    # Quem fecha conta na gaveta exatamente o que a conta de fora diz que está lá.
    fechado, dinheiro = (await fechar(client, dia.atendente, dia.gaveta())).json(), dia.dinheiro()
    esperado = {"diferenca_centavos": 0, "esperado_centavos": dia.gaveta(), "sangrias_centavos": dia.caixa["sangria"], "suprimentos_centavos": dia.caixa["suprimento"]}
    esperado["pedidos_a_receber"] = sum(not pedido.partes and pedido.situacao != "cancelado" for pedido in dia.pedidos)
    esperado |= {f"{prefixo}{forma}_centavos": dinheiro[forma][qual] for qual, prefixo in enumerate(("", "devolvido_")) for forma in FORMAS}
    conferir("fechamento do caixa", "as contas do caixa", {campo: fechado[campo] for campo in esperado}, esperado)
    # E o que a API diz num lugar é o que ela diz nos outros.
    lista, relatorio = await ver(client, dono, "pedidos"), await ver(client, dono, f"relatorios?de={ABERTURA.date()}&ate={ABERTURA.date()}")
    assert [pedido["numero"] for pedido in lista] == list(range(PEDIDOS, 0, -1)) and await ver(client, dono, "fila") == []
    assert relatorio["resumo"]["vendido_centavos"] == sum(pedido["total_centavos"] for pedido in lista if pedido["preparo"] != "cancelado")
    assert [(linha["recebido_centavos"], linha["devolvido_centavos"]) for linha in relatorio["formas"]] == [(fechado[f"{forma}_centavos"], fechado[f"devolvido_{forma}_centavos"]) for forma in FORMAS]
