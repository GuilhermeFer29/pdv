"""Quem está chamando e de qual loja. Toda rota de negócio depende de `get_contexto`."""
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import ColumnElement, collate
from sqlmodel import SQLModel, select
from sqlmodel.ext.asyncio.session import AsyncSession
from sqlmodel.sql.expression import SelectOfScalar

from app.database import get_session
from app.models import Perfil, User
from app.security import TokenError, decode_access_token

_bearer = HTTPBearer(auto_error=False)
# O maior número que cabe na coluna `id` das tabelas.
MAIOR_ID = 2**31 - 1


@dataclass(frozen=True)
class Contexto:
    usuario: User
    loja_id: int


def sem_sessao(detalhe: str = "Sessão inválida ou vencida") -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detalhe, headers={"WWW-Authenticate": "Bearer"})


async def get_contexto(
    credenciais: HTTPAuthorizationCredentials | None = Depends(_bearer),
    session: AsyncSession = Depends(get_session),
) -> Contexto:
    if credenciais is None:
        raise sem_sessao("Entre no sistema para continuar")
    try:
        usuario_id, versao = decode_access_token(credenciais.credentials)
    except TokenError:
        raise sem_sessao() from None
    usuario = await session.get(User, usuario_id)
    if usuario is None or not usuario.ativo or usuario.versao_da_sessao != versao:
        raise sem_sessao()
    # A loja vem sempre do cadastro do usuário, nunca de um campo enviado pelo navegador.
    return Contexto(usuario=usuario, loja_id=usuario.loja_id)


def exigir_perfil(*perfis: Perfil):
    """Dependência de rota: só passa quem entrou com um dos perfis citados."""

    async def conferir(contexto: Contexto = Depends(get_contexto)) -> Contexto:
        if contexto.usuario.perfil not in perfis:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Seu perfil não pode fazer isso")
        return contexto

    return conferir


exigir_dono = exigir_perfil(Perfil.DONO)
exigir_balcao = exigir_perfil(Perfil.DONO, Perfil.ATENDENTE)


def da_loja[Modelo: SQLModel](modelo: type[Modelo], loja_id: int) -> SelectOfScalar[Modelo]:
    """Onde começa toda consulta de tabela de negócio: só enxerga as linhas da loja de quem chama."""
    return select(modelo).where(modelo.loja_id == loja_id)


def no_dicionario(nome: ColumnElement[str]) -> ColumnElement[str]:
    """A ordem das listas: "Água" antes de "Batata", sem diferenciar maiúscula nem acento."""
    # Esta ordem já vem em todo PostgreSQL feito com o ICU, como o da imagem e os dos instaladores: não depende do idioma em que o banco foi criado.
    return collate(nome, "und-x-icu")


async def buscar_da_loja[Modelo: SQLModel](session: AsyncSession, modelo: type[Modelo], registro_id: int, loja_id: int, nao_achou: str) -> Modelo:
    """Um registro da loja pelo número. O de outra loja recebe o mesmo 404 de um que não existe."""
    registro = None
    # Número que não cabe na coluna não é de ninguém, e a consulta cairia se ele chegasse ao banco.
    if 0 < registro_id <= MAIOR_ID:
        registro = (await session.exec(da_loja(modelo, loja_id).where(modelo.id == registro_id))).first()
    if registro is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=nao_achou)
    return registro
