"""Cria uma loja de verdade e o dono dela, perguntando os dados. Uso, em `backend/`: uv run python -m scripts.criar_loja"""
import asyncio
import sys
from collections.abc import Callable
from getpass import getpass

from fastapi import HTTPException
from pydantic import ValidationError

from app.database import async_session_maker, engine
from app.models import Perfil
from app.schemas.loja import LojaDados, UsuarioCriar
from app.services.loja import criar_loja

# O dono troca na tela da loja.
MINUTOS_DE_ATRASO = 15
# Um cadastro que vale. Cada resposta entra no campo dela e é conferida pelas mesmas regras da tela.
MODELO = {"nome": "Dono", "email": "dono@loja.example", "senha": "12345678", "perfil": Perfil.DONO}


class Recusa(Exception):
    """O comando não pode continuar. A frase vai para a tela."""


def _ler(pergunta: str, secreta: bool = False) -> str:
    try:
        # Sem um terminal não há tela para esconder a senha: ela chega pela entrada padrão, que não a mostra.
        return getpass(pergunta) if secreta and sys.stdin.isatty() else input(pergunta)
    except EOFError:
        raise Recusa("Faltou responder. Nada foi gravado.") from None


def _perguntar[Resposta](pergunta: str, conferir: Callable[[str], Resposta], ajuda: str, secreta: bool = False) -> Resposta:
    """Pergunta até a resposta servir."""
    while True:
        try:
            return conferir(_ler(pergunta, secreta))
        except ValidationError:
            # Frase fixa: a do erro repete a senha recusada.
            print(ajuda)


def _perguntar_do_dono(campo: str, pergunta: str, ajuda: str, secreta: bool = False) -> str:
    return _perguntar(pergunta, lambda texto: getattr(UsuarioCriar.model_validate(MODELO | {campo: texto}), campo), ajuda, secreta)


def _escolher_senha() -> str:
    while True:
        senha = _perguntar_do_dono("senha", "Senha, com pelo menos 8 letras ou números (não aparece enquanto você digita): ", "A senha precisa de 8 a 128 letras ou números.", secreta=True)
        if _ler("A mesma senha, de novo: ", secreta=True) == senha:
            return senha
        print("As duas senhas ficaram diferentes. Escolha de novo.")


def _perguntar_tudo() -> tuple[LojaDados, UsuarioCriar]:
    loja = _perguntar("Nome da loja: ", lambda texto: LojaDados(nome=texto, minutos_atraso=MINUTOS_DE_ATRASO), "O nome da loja precisa de 2 a 120 letras.")
    nome = _perguntar_do_dono("nome", "Nome do dono: ", "O nome precisa de 2 a 120 letras.")
    email = _perguntar_do_dono("email", "E-mail do dono, com que ele vai entrar: ", "Escreva o e-mail inteiro, como ana@lanchonete.com.br.")
    return loja, UsuarioCriar(nome=nome, email=email, senha=_escolher_senha(), perfil=Perfil.DONO)


async def _gravar(loja: LojaDados, dono: UsuarioCriar) -> str:
    try:
        async with async_session_maker() as session:
            criado = await criar_loja(session, loja, dono)
    except HTTPException as recusa:
        raise Recusa(f"{recusa.detail}. Nada foi gravado.") from None
    finally:
        await engine.dispose()
    return f"A loja {loja.nome} foi criada. Entre com o e-mail {criado.email} e a senha que você escolheu."


if __name__ == "__main__":
    try:
        if len(sys.argv) > 1:
            raise Recusa("Rode o comando sozinho: ele pergunta tudo. O que vai junto dele, como uma senha, fica no histórico do computador. Nada foi gravado.")
        print(asyncio.run(_gravar(*_perguntar_tudo())))
    except Recusa as recusa:
        raise SystemExit(str(recusa)) from None
    except KeyboardInterrupt:
        raise SystemExit("\nNada foi gravado.") from None
