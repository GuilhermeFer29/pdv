"""Cria a loja de exemplo num banco que ainda não tem loja. Uso, em `backend/`, com a senha dos três usuários na variável SENHA_INICIAL, do terminal ou do `.env`: uv run python -m scripts.semear"""
import asyncio
from functools import partial

from pydantic import ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.exc import DBAPIError
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.database import async_session_maker, engine
from app.deps import Contexto
from app.models import Perfil, Store, TipoMovimento, User
from app.schemas.clientes import ClienteDados
from app.schemas.estoque import ContagemDados
from app.schemas.loja import LojaDados, UsuarioCriar
from app.schemas.produtos import CategoriaDados, ProdutoDados
from app.services.clientes import salvar_cliente
from app.services.estoque import lancar
from app.services.loja import criar_usuario
from app.services.produtos import salvar_categoria, salvar_produto

# O final `.example` é reservado: nenhum destes e-mails é de alguém. O do dono também diz se a loja de exemplo já existe, porque nenhuma tela troca e-mail.
EMAILS = {perfil: f"{perfil.value}@lanchonete.example" for perfil in Perfil}
# O que um produto simples tem. Cada um troca só o que tem de diferente.
SIMPLES = {"unidade": "un", "tipo": "unidade", "estoque_minimo": 0, "vendavel": True, "ativo": True, "remocoes": [], "receita": [], "adicionais": []}
# O DDD 29 não existe: nenhum destes telefones é de alguém.
CLIENTES = [
    {"nome": "Ana do Exemplo", "telefone": "29900000001", "enderecos": [{"logradouro": "Rua do Exemplo", "numero": "10", "bairro": "Bairro Modelo", "referencia": "Portão azul"}]},
    {"nome": "Beto Fictício", "telefone": "29900000002", "observacao": "Prefere sem cebola", "enderecos": [{"logradouro": "Avenida Inventada", "numero": "200", "bairro": "Bairro Modelo", "complemento": "Apto 31"}]},
    {"nome": "Oficina Faz de Conta", "telefone": "2930000003", "enderecos": [{"logradouro": "Travessa do Teste", "numero": "s/n", "bairro": "Vila Modelo"}, {"logradouro": "Rua do Exemplo", "numero": "55", "bairro": "Bairro Modelo"}]},
]


SEM_BANCO = "O banco de dados não respondeu. Na pasta do projeto, rode `docker compose up -d --wait postgres` e depois este comando de novo."
SEM_TABELAS = "Faltam tabelas neste banco, ou elas são de uma versão antiga. Em `backend/`, rode `uv run alembic upgrade head` e depois este comando de novo."


class Recusa(Exception):
    """O comando não pode rodar assim. A frase vai para a tela."""


class _Ambiente(BaseSettings):
    """Só este comando lê a senha: a do terminal vale mais que a do `.env`. Ela não fica nas configurações da API."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    senha_inicial: str = ""


def _conferir_usuarios() -> list[UsuarioCriar]:
    try:
        senha = _Ambiente().senha_inicial
        return [UsuarioCriar(nome=f"{perfil.value.capitalize()} de exemplo", email=email, senha=senha, perfil=perfil) for perfil, email in EMAILS.items()]
    except ValidationError:
        # Frase fixa, e sem o erro original: ele repete a senha recusada.
        raise Recusa("Falta uma senha de 8 a 128 letras na variável SENHA_INICIAL, do terminal ou do backend/.env. Nada foi gravado.") from None


async def _ja_existe(session: AsyncSession) -> bool:
    """Se a loja de exemplo já está no banco. Com qualquer outra loja, antiga ou nova, o comando se recusa."""
    exemplo = (await session.exec(select(User.loja_id).where(User.email == EMAILS[Perfil.DONO]))).first()
    if (await session.exec(select(Store.id).where(Store.id.is_distinct_from(exemplo)).limit(1))).first() is not None:
        raise Recusa("Já existe outra loja neste banco, e este comando é só para um banco de exemplo. Nada foi gravado.")
    return exemplo is not None


async def _criar_loja(session: AsyncSession, usuarios: list[UsuarioCriar]) -> Contexto:
    """A loja, que nenhuma tela cria, e os três usuários. Devolve o dono, em nome de quem o resto é cadastrado."""
    loja = Store(**LojaDados(nome="Lanchonete Modelo", minutos_atraso=15).model_dump())
    session.add(loja)
    await session.flush()
    criados = [await criar_usuario(session, loja.id, dados) for dados in usuarios]
    [dono] = [usuario for usuario in criados if usuario.perfil is Perfil.DONO]
    return Contexto(usuario=dono, loja_id=loja.id)


async def _criar_produto(session: AsyncSession, loja_id: int, categoria_id: int, nome: str, preco_centavos: int, custo_centavos: int, **campos: object) -> int:
    dados = {**SIMPLES, "categoria_id": categoria_id, "nome": nome, "preco_centavos": preco_centavos, "custo_centavos": custo_centavos, **campos}
    return (await salvar_produto(session, loja_id, ProdutoDados.model_validate(dados))).id


async def _criar_catalogo(session: AsyncSession, contexto: Contexto) -> None:
    nomes = {"Lanches": False, "Porções": False, "Bebidas": True, "Ingredientes": True}
    categorias = [CategoriaDados(nome=nome, ordem=ordem, controla_estoque=controla) for ordem, (nome, controla) in enumerate(nomes.items(), start=1)]
    lanches, porcoes, bebidas, ingredientes = [(await salvar_categoria(session, contexto.loja_id, dados)).id for dados in categorias]
    criar = partial(_criar_produto, session, contexto.loja_id)

    # Os ingredientes primeiro: a receita e os adicionais apontam para eles. Quantidade é em milésimos: 50 é cinquenta gramas de um produto em quilo.
    pao = await criar(ingredientes, "Pão de hambúrguer", 0, 120, vendavel=False, estoque_minimo=20_000)
    carne = await criar(ingredientes, "Hambúrguer", 0, 350, vendavel=False, estoque_minimo=20_000)
    queijo = await criar(ingredientes, "Queijo prato", 0, 4500, vendavel=False, unidade="kg", estoque_minimo=1000)
    bacon = await criar(ingredientes, "Bacon", 0, 3800, vendavel=False, unidade="kg", estoque_minimo=1000)

    bacon_extra = {"nome": "Bacon extra", "preco_centavos": 500, "ingrediente_id": bacon, "quantidade": 50}
    queijo_extra = {"nome": "Queijo extra", "preco_centavos": 400, "ingrediente_id": queijo, "quantidade": 30}
    ovo = {"nome": "Ovo", "preco_centavos": 300}
    receita = [{"ingrediente_id": ingrediente, "quantidade": quantidade} for ingrediente, quantidade in ((pao, 1000), (carne, 1000), (queijo, 30), (bacon, 50))]
    await criar(lanches, "X-bacon", 2200, 800, tipo="composto", receita=receita, remocoes=["sem cebola", "sem tomate", "sem maionese"], adicionais=[bacon_extra, queijo_extra, ovo])
    await criar(lanches, "X-salada", 1800, 650, remocoes=["sem cebola", "sem tomate", "sem alface"], adicionais=[bacon_extra, ovo])
    await criar(lanches, "Misto quente", 1000, 350, remocoes=["sem manteiga"], adicionais=[queijo_extra])
    await criar(lanches, "Cachorro-quente", 1200, 400, remocoes=["sem cebola", "sem milho", "sem batata palha"])

    await criar(porcoes, "Batata frita", 2500, 900, remocoes=["sem sal"], adicionais=[{"nome": "Cheddar", "preco_centavos": 600}, bacon_extra])
    await criar(porcoes, "Calabresa acebolada", 3200, 1400, remocoes=["sem cebola"])
    await criar(porcoes, "Frango a passarinho", 3500, 1500, remocoes=["sem alho"], adicionais=[{"nome": "Molho da casa", "preco_centavos": 200}])

    # Códigos que começam com 2 são de uso interno das lojas: nenhum é de uma marca. A contagem deixa uma bebida acabando e outra esgotada.
    for nome, preco, custo, codigo, minimo, contagem in (
        ("Refrigerante lata", 700, 320, "2000000000015", 12_000, 48_000),
        ("Refrigerante 2 litros", 1400, 750, "2000000000022", 4000, 10_000),
        ("Água mineral", 400, 120, "2000000000039", 12_000, 5000),
        ("Suco de laranja", 900, 400, "2000000000046", 6000, 0),
    ):
        bebida = await criar(bebidas, nome, preco, custo, codigo_de_barras=codigo, estoque_minimo=minimo)
        await lancar(session, contexto, TipoMovimento.CONTAGEM, ContagemDados(produto_id=bebida, quantidade=contagem, motivo="Primeira contagem"))


async def semear(usuarios: list[UsuarioCriar]) -> str:
    """Grava tudo ou nada, e devolve a frase que conta o que aconteceu."""
    # Cada regra do sistema confirma a sua gravação. Aqui a sessão entra numa transação já aberta: o que as regras confirmam é só um ponto
    # dentro dela, e o banco só guarda quando este bloco termina. Uma falha em qualquer lugar desfaz tudo.
    async with engine.begin() as conexao, async_session_maker(bind=conexao, join_transaction_mode="create_savepoint") as session:
        if await _ja_existe(session):
            return "A loja de exemplo já existe. Nada mudou, nem a senha. Para entrar:"
        contexto = await _criar_loja(session, usuarios)
        await _criar_catalogo(session, contexto)
        for cliente in CLIENTES:
            await salvar_cliente(session, contexto.loja_id, ClienteDados.model_validate(cliente))
    return "A Lanchonete Modelo foi criada. Entre com a senha que você escolheu:"


async def _rodar() -> None:
    try:
        print(await semear(_conferir_usuarios()))
    except OSError:
        raise Recusa(SEM_BANCO) from None
    except DBAPIError as erro:
        # Os códigos são do PostgreSQL: a conexão caiu (08), ele está ligando ou desligando (57), a tabela ou a coluna não existe.
        codigo = erro.orig.sqlstate or ""
        if codigo[:2] in ("08", "57") or codigo in ("42P01", "42703"):
            raise Recusa(SEM_TABELAS if codigo.startswith("42") else SEM_BANCO) from None
        raise
    finally:
        await engine.dispose()
    for perfil, email in EMAILS.items():
        print(f"  {perfil.value}: {email}")


if __name__ == "__main__":
    try:
        asyncio.run(_rodar())
    except Recusa as recusa:
        raise SystemExit(str(recusa)) from None
