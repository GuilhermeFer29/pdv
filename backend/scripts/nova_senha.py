"""Cria uma senha nova para quem esqueceu a sua e não tem outro dono a quem pedir. Não pede a antiga: serve a quem tem acesso ao computador do sistema. Uso, em `backend/`: uv run python -m scripts.nova_senha"""
import asyncio
import sys
from getpass import getpass

from app.database import async_session_maker, engine
from app.models import User
from app.schemas.auth import CriarSenha
from app.services.auth import embaralhar, gravar_senha


def _perguntar() -> tuple[str, str]:
    pergunta = "Senha nova, de 8 a 128 letras (não aparece enquanto você digita): "
    try:
        email = input("E-mail de quem vai ganhar a senha nova: ").strip().lower()
        # Sem um terminal não há tela para esconder a senha: ela chega pela entrada padrão, que não a mostra.
        return email, CriarSenha(senha=getpass(pergunta) if sys.stdin.isatty() else input(pergunta)).senha
    except (EOFError, KeyboardInterrupt):
        raise SystemExit("\nFaltou responder. Nada mudou.") from None
    except ValueError:
        # Frase fixa, e sem o erro original: ele repete a senha recusada.
        raise SystemExit("A senha precisa de 8 a 128 letras. Nada mudou.") from None


async def _trocar(email: str, senha: str) -> str:
    try:
        async with async_session_maker() as session:
            usuario = await gravar_senha(session, User.email == email, await embaralhar(senha))
    finally:
        await engine.dispose()
    if usuario is None:
        raise SystemExit(f"Ninguém entra no sistema com o e-mail {email}. Confira o e-mail e rode de novo. Nada mudou.")
    return f"A senha de {email} foi trocada" + (". Entre com a nova em todos os aparelhos." if usuario.ativo else ", mas este acesso está desativado: um dono precisa reativar na tela da loja.")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        raise SystemExit("Rode o comando sem nada depois do nome: ele pergunta o e-mail e a senha. O que vai escrito junto fica no histórico do terminal. Nada mudou.")
    print(asyncio.run(_trocar(*_perguntar())))
