"""Regras do cadastro de clientes."""
from collections import defaultdict

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import aliased
from sqlmodel import func, or_, select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.deps import buscar_da_loja, da_loja, no_dicionario
from app.models import Address, Customer
from app.schemas.clientes import ClienteDados, ClienteSaida, limpar_telefone

MAXIMO_NA_LISTA = 20
# A busca compara sem acento, no banco e aqui, com a mesma tabela. O acento gravado separado da letra sai.
COM_ACENTO, SEM_ACENTO = "áàâãäéèêëíìîïóòôõöúùûüçñ", "aaaaaeeeeiiiiooooouuuucn"
ACENTOS_SOLTOS = "\u0300\u0301\u0302\u0303\u0308\u0327"
_TIRAR_ACENTO = str.maketrans(COM_ACENTO, SEM_ACENTO, ACENTOS_SOLTOS)


def _montar(cliente: Customer, enderecos: list[Address]) -> ClienteSaida:
    return ClienteSaida.model_validate(cliente.model_dump() | {"enderecos": enderecos}, from_attributes=True)


async def buscar_clientes(session: AsyncSession, loja_id: int, busca: str) -> list[ClienteSaida]:
    """Os últimos cadastrados com aquele pedaço de nome ou de telefone, como no dicionário, ou de todos, sem busca, do mais novo para o mais antigo. Duas consultas: os clientes e os endereços deles."""
    consulta = da_loja(Customer, loja_id)
    if nome := busca.lower().translate(_TIRAR_ACENTO):
        # No PostgreSQL, o que sobra na primeira lista sem par na segunda é apagado. `autoescape` faz de % e _ texto comum.
        filtros = [func.translate(func.lower(Customer.nome), COM_ACENTO + ACENTOS_SOLTOS, SEM_ACENTO).contains(nome, autoescape=True)]
        # Só é pedaço de telefone o que tem apenas algarismos e pontuação: "bar 24" não traz todo telefone com 24.
        if (telefone := limpar_telefone(busca)).isdecimal():
            filtros.append(Customer.telefone.contains(telefone))
        consulta = consulta.where(or_(*filtros))
    consulta = consulta.order_by(Customer.id.desc()).limit(MAXIMO_NA_LISTA)
    if nome:
        achado = aliased(Customer, consulta.subquery())
        consulta = select(achado).order_by(no_dicionario(achado.nome), achado.id.desc())
    clientes = (await session.exec(consulta)).all()
    enderecos = defaultdict(list)
    dos_clientes = da_loja(Address, loja_id).where(Address.cliente_id.in_([cliente.id for cliente in clientes]))
    for endereco in (await session.exec(dos_clientes.order_by(Address.id))).all():
        enderecos[endereco.cliente_id].append(endereco)
    return [_montar(cliente, enderecos[cliente.id]) for cliente in clientes]


async def salvar_cliente(session: AsyncSession, loja_id: int, dados: ClienteDados, cliente_id: int | None = None) -> ClienteSaida:
    """Sem número, cria o cliente; com número, troca o cadastro inteiro do que já existe na loja, com os endereços."""
    cliente = Customer(loja_id=loja_id) if cliente_id is None else await buscar_da_loja(session, Customer, cliente_id, loja_id, "Cliente não encontrado")
    if cliente_id is not None:
        # Trava o cliente até o fim da gravação: quem altera ao mesmo tempo aguarda aqui, e não sobra uma mistura dos endereços das duas.
        travar = da_loja(Customer, loja_id).where(Customer.id == cliente_id).with_for_update()
        await session.exec(travar, execution_options={"populate_existing": True})
        for antigo in (await session.exec(da_loja(Address, loja_id).where(Address.cliente_id == cliente_id))).all():
            await session.delete(antigo)
    session.add(cliente.sqlmodel_update(dados.model_dump(exclude={"enderecos"})))
    try:
        # Os endereços antigos saem do banco antes de os novos entrarem, e o cliente novo ganha o seu número.
        await session.flush()
    except IntegrityError:
        # Quem garante o telefone único na loja é o banco: vale também para dois cadastros ao mesmo tempo.
        await session.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Já existe um cliente com esse telefone") from None
    enderecos = [Address(loja_id=loja_id, cliente_id=cliente.id, **endereco.model_dump()) for endereco in dados.enderecos]
    session.add_all(enderecos)
    await session.commit()
    return _montar(cliente, enderecos)
