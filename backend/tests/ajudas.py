"""Atalhos para montar o cenário dos testes."""
import json
from dataclasses import dataclass

from app import database as app_database
from app.models import Perfil, Store, User
from app.security import create_access_token, hash_password

SENHA = "senha-de-teste"
_SENHA_GUARDADA = hash_password(SENHA)


@dataclass(frozen=True)
class Acesso:
    loja_id: int
    usuario_id: int
    email: str
    cabecalho: dict[str, str]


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
        return Acesso(loja_id=loja_id, usuario_id=usuario.id, email=email, cabecalho=cabecalho)


async def desativar(usuario_id: int) -> None:
    async with app_database.async_session_maker() as session:
        usuario = await session.get(User, usuario_id)
        usuario.ativo = False
        await session.commit()


CATEGORIA = {"nome": "Bebidas", "ordem": 1}
# Um cadastro completo de produto: cada teste troca só o campo que quer conferir.
PRODUTO = {
    "nome": "Refrigerante lata", "categoria_id": None, "preco_centavos": 700, "unidade": "un", "estoque_minimo": 6000, "vendavel": True, "ativo": True,
    "remocoes": [], "ncm": None, "cest": None, "origem": None, "csosn": None, "cclasstrib": None,
}
# Valor do campo que o teste quer deixar de fora do cadastro enviado.
FALTA = object()


async def ver(client, quem: Acesso, rota: str):
    return (await client.get(f"/api/{rota}", headers=quem.cabecalho)).json()


async def gravar(client, quem: Acesso, rota: str, **campos):
    """Cria (`categorias`, `produtos`) ou, com o número na rota (`produtos/7`), altera um cadastro completo com os campos trocados. O corpo vai escrito à mão, para um texto estragado chegar à API como foi enviado."""
    completo = {**(CATEGORIA if rota.startswith("categorias") else PRODUTO), **campos}
    enviado = {campo: valor for campo, valor in completo.items() if valor is not FALTA}
    return await client.request("PUT" if "/" in rota else "POST", f"/api/{rota}", content=json.dumps(enviado), headers={**quem.cabecalho, "Content-Type": "application/json"})
