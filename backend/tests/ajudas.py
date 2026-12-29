"""Atalhos para montar o cenário dos testes."""
import asyncio
import json
from dataclasses import dataclass
from uuid import uuid4

from sqlalchemy import event, text
from sqlmodel import SQLModel, select

from app import database as app_database
from app.models import Perfil, Product, Store, User
from app.models.estoque import StockMovement, TipoMovimento
from app.security import create_access_token, hash_password

SENHA = "senha-de-teste"
_SENHA_GUARDADA = hash_password(SENHA)


@dataclass(frozen=True)
class Acesso:
    loja_id: int
    usuario_id: int
    email: str
    cabecalho: dict[str, str]
    nome: str = ""


async def criar_acesso(nome_da_loja: str, perfil: Perfil = Perfil.DONO, loja_id: int | None = None, ativo: bool = True) -> Acesso:
    """Cria um usuário já com sessão. Sem `loja_id`, cria também a loja."""
    async with app_database.async_session_maker() as session:
        if loja_id is None:
            loja = Store(nome=nome_da_loja)
            session.add(loja)
            await session.flush()
            loja_id = loja.id
        email = f"{perfil.value}-{loja_id}-{'ativo' if ativo else 'desativado'}@teste.dev"
        usuario = User(loja_id=loja_id, nome=f"{perfil.value} {nome_da_loja}", email=email, senha_hash=_SENHA_GUARDADA, perfil=perfil, ativo=ativo)
        session.add(usuario)
        await session.commit()
        cabecalho = {"Authorization": f"Bearer {create_access_token(usuario.id)}"}
        return Acesso(loja_id=loja_id, usuario_id=usuario.id, email=email, cabecalho=cabecalho, nome=usuario.nome)


async def desativar(usuario_id: int) -> None:
    async with app_database.async_session_maker() as session:
        usuario = await session.get(User, usuario_id)
        usuario.ativo = False
        await session.commit()


CATEGORIA = {"nome": "Bebidas", "ordem": 1, "controla_estoque": True}
# Um cadastro completo de produto: cada teste troca só o campo que quer conferir.
PRODUTO = {
    "nome": "Refrigerante lata", "categoria_id": None, "preco_centavos": 700, "unidade": "un", "estoque_minimo": 6000, "vendavel": True, "ativo": True,
    "remocoes": [], "ncm": None, "cest": None, "origem": None, "csosn": None, "cclasstrib": None,
    "codigo_de_barras": None, "custo_centavos": None,
    # Os três últimos só existem na resposta: enviados junto, não valem. Quem decide são o tipo, a categoria e o livro do estoque, aqui ainda sem movimento.
    "tipo": "unidade", "receita": [], "adicionais": [], "controla_estoque": True, "disponivel": None, "situacao": "ok",
}
ENDERECO = {"logradouro": "Rua das Flores", "numero": "120-A", "bairro": "Centro", "complemento": "", "referencia": ""}
CLIENTE = {"nome": "José Conceição", "telefone": "43900001234", "observacao": "", "enderecos": [ENDERECO]}
# Valor do campo que o teste quer deixar de fora do cadastro enviado.
FALTA = object()


async def ver(client, quem: Acesso, rota: str):
    return (await client.get(f"/api/{rota}", headers=quem.cabecalho)).json()


def como_ve(perfil: Perfil, *produtos: dict) -> list[dict]:
    """Os produtos como a lista os mostra a este perfil: iguais aos do dono, só que sem o custo."""
    return [{campo: valor for campo, valor in produto.items() if perfil is Perfil.DONO or campo != "custo_centavos"} for produto in produtos]


async def gravar(client, quem: Acesso, rota: str, **campos):
    """Cria (`categorias`, `produtos`) ou, com o número na rota (`produtos/7`), altera um cadastro completo com os campos trocados. O corpo vai escrito à mão, para um texto estragado chegar à API como foi enviado."""
    completo = {**(CATEGORIA if rota.startswith("categorias") else PRODUTO), **campos}
    # O mesmo vale para `clientes` e `clientes/7`.
    if rota.startswith("clientes"):
        completo = {**CLIENTE, **campos}
    # `pedidos` não tem cadastro de exemplo: vai só o que o teste monta.
    if rota.startswith("pedidos"):
        completo = campos
    enviado = {campo: valor for campo, valor in completo.items() if valor is not FALTA}
    return await client.request("PUT" if "/" in rota else "POST", f"/api/{rota}", content=json.dumps(enviado), headers={**quem.cabecalho, "Content-Type": "application/json"})


def pedir(total_centavos: object, *itens: tuple, **campos) -> dict:
    """Os campos de um pedido de balcão, com identificador novo, para o `gravar`. Cada item é o produto, quantas unidades e, se houver, os outros campos dele."""
    linhas = [{"produto_id": produto["id"], "unidades": unidades, **dict(*resto)} for produto, unidades, *resto in itens]
    return {"rota": "pedidos", "identificador": str(uuid4()), "tipo": "balcao", "itens": linhas, "total_centavos": total_centavos, **campos}


async def montar_lanchonete(client, quem: Acesso) -> dict[str, dict]:
    """Uma lanchonete pequena: pão, hambúrguer e bacon como ingredientes, e o x-bacon composto, com o "bacon extra"."""
    itens = {}
    for chave, nome, unidade in (("pao", "Pão", "un"), ("carne", "Hambúrguer", "un"), ("bacon", "Bacon", "kg")):
        itens[chave] = (await gravar(client, quem, "produtos", nome=nome, unidade=unidade, vendavel=False)).json()
    receita = [{"ingrediente_id": itens[chave]["id"], "quantidade": quantidade} for chave, quantidade in (("pao", 1000), ("carne", 1000), ("bacon", 50))]
    extra = {"nome": "Bacon extra", "preco_centavos": 500, "ingrediente_id": itens["bacon"]["id"], "quantidade": 50}
    return itens | {"xbacon": (await gravar(client, quem, "produtos", nome="X-bacon", preco_centavos=2200, remocoes=["sem cebola"], tipo="composto", receita=receita, adicionais=[extra])).json()}


def anotar_consultas(engine) -> list[str]:
    """Devolve a lista onde entra, daqui até o fim do teste, cada comando que chega ao banco."""
    comandos: list[str] = []
    event.listen(engine.sync_engine, "before_cursor_execute", lambda conexao, cursor, comando, *resto: comandos.append(comando))
    return comandos


async def ao_mesmo_tempo(client, quem: Acesso, *gravacoes: dict) -> list:
    """Faz as gravações (os campos de `gravar`, com a `rota`) ao mesmo tempo. Antes abre uma conexão com o banco para cada uma: sem isso, a segunda ainda estaria abrindo a sua quando a primeira acabasse."""
    await asyncio.gather(*[ver(client, quem, "produtos") for _ in gravacoes])
    return await asyncio.gather(*[gravar(client, quem, **gravacao) for gravacao in gravacoes])


async def lancar(client, quem: Acesso, rota: str, produto: dict, quantidade: object = 1000, **campos):
    """Lança no estoque do produto por `entradas`, `perdas` ou `contagens`. O corpo vai escrito à mão, como em `gravar`, e `FALTA` deixa o campo de fora."""
    enviado = {campo: valor for campo, valor in ({"produto_id": produto["id"], "quantidade": quantidade} | campos).items() if valor is not FALTA}
    return await client.post(f"/api/estoque/{rota}", content=json.dumps(enviado), headers={**quem.cabecalho, "Content-Type": "application/json"})


async def enviar(client, quem: Acesso, rota: str, metodo: str = "POST", **campos):
    """Chama uma rota do caixa ou do pagamento, que não têm cadastro de exemplo. O corpo vai escrito à mão, como em `gravar`, e `FALTA` deixa o campo de fora."""
    enviado = {campo: valor for campo, valor in campos.items() if valor is not FALTA}
    return await client.request(metodo, f"/api/{rota}", content=json.dumps(enviado), headers={**quem.cabecalho, "Content-Type": "application/json"})


async def vender(client, quem: Acesso, preco_centavos: int, unidades: int = 1) -> int:
    """Registra um pedido de um produto só, a receber, e devolve o número de registro dele."""
    produto = (await gravar(client, quem, "produtos", preco_centavos=preco_centavos)).json()
    return (await gravar(client, quem, **pedir(preco_centavos * unidades, (produto, unidades)))).json()["id"]


async def pagar(client, quem: Acesso, pedido_id: int, *partes: tuple, metodo: str = "POST"):
    """Recebe o pedido ou, com PUT, corrige o pagamento. Cada parte é a forma, o valor e, se houver, o que o cliente entregou."""
    linhas = [dict(zip(("forma", "valor_centavos", "recebido_centavos"), parte, strict=False)) for parte in partes]
    return await enviar(client, quem, f"pedidos/{pedido_id}/pagamento", metodo, partes=linhas)


async def fechar(client, quem: Acesso, contado: int = 0, caixa_id: int | None = None):
    """Fecha o caixa aberto da loja ou, com o número, o que o teste disser."""
    numero = (await ver(client, quem, "caixa"))["id"] if caixa_id is None else caixa_id
    return await enviar(client, quem, "caixa/fechar", caixa_id=numero, contado_centavos=contado)


async def cancelar(client, quem: Acesso, pedido_id: int, lanche_feito: object = False, motivo: object = "Desistiu", **campos):
    """Cancela o pedido. Em `campos` vão a senha e o e-mail do dono, quando o teste os manda."""
    return await enviar(client, quem, f"pedidos/{pedido_id}/cancelar", motivo=motivo, lanche_feito=lanche_feito, **campos)


async def guardado(tabela: type[SQLModel]) -> list[dict]:
    """Tudo o que está na tabela, na ordem em que entrou."""
    async with app_database.async_session_maker() as session:
        return [linha.model_dump() for linha in (await session.exec(select(tabela).order_by(tabela.id))).all()]


async def plantar_movimento(quem: Acesso, produto: dict, tipo: str, quantidade: int) -> None:
    """Escreve direto no livro, em nome de `quem`, uma linha que as rotas do estoque não gravam: de venda, de cancelamento, ou de uma loja com o produto de outra."""
    async with app_database.async_session_maker() as session:
        session.add(StockMovement(loja_id=quem.loja_id, produto_id=produto["id"], tipo=TipoMovimento(tipo), quantidade=quantidade, motivo="", usuario_id=quem.usuario_id))
        await session.commit()


async def _quantos_esperam() -> int:
    """Quantas conexões deste banco de teste estão paradas à espera de uma trava."""
    async with app_database.async_session_maker() as session:
        return (await session.exec(text("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"))).scalar_one()


async def em_fila(alvo: dict, *chamadas, tabela: type[SQLModel] = Product) -> list:
    """Segura no banco o produto, ou a linha de outra tabela, põe as chamadas na fila dele, nesta ordem, e só então solta: elas disputam ao mesmo tempo, e quem chega primeiro é sempre a mesma."""
    async with app_database.async_session_maker() as session, asyncio.timeout(10):
        await session.exec(select(tabela).where(tabela.id == alvo["id"]).with_for_update())
        na_fila = []
        for chamada in chamadas:
            na_fila.append(asyncio.create_task(chamada))
            while await _quantos_esperam() < len(na_fila):
                await asyncio.sleep(0.01)
    return await asyncio.gather(*na_fila)
