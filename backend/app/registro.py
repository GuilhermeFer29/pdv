"""O que o registro do servidor não guarda: o nome, o telefone e o endereço de quem compra. Vale para quem sobe a API com `uvicorn app.main:app`, sem opção nenhuma."""
import logging
from traceback import format_tb

from sqlalchemy.exc import DBAPIError


def _cortar_a_busca(registro: logging.LogRecord) -> bool:
    """Tira de cada acesso o que vem depois do `?`: a busca de clientes leva um nome ou um telefone."""
    if isinstance(registro.args, tuple):
        registro.args = tuple(parte.partition("?")[0] if isinstance(parte, str) else parte for parte in registro.args)
    return True


def _calar_o_banco(registro: logging.LogRecord) -> bool:
    """Do erro do banco fica o lugar do código, o comando sem os valores e a regra que recusou."""
    erro = registro.exc_info[1] if registro.exc_info else None
    if isinstance(erro, DBAPIError):
        original = erro.orig.__cause__
        # O detalhe do PostgreSQL repete a linha recusada inteira. Na família 22, a dos valores errados, até a mensagem repete o valor.
        familia = (getattr(original, "sqlstate", None) or "22")[:2]
        motivo = "um valor que não serve" if familia == "22" else original.args[0]
        registro.exc_text = f"{''.join(format_tb(erro.__traceback__))}{type(original).__name__}: {motivo}\n[SQL: {erro.statement}]"
        registro.exc_info = None
    return True


def calar_dados_de_cliente() -> None:
    # O uvicorn prepara o registro dele antes de carregar a API: os filtros postos aqui ficam.
    logging.getLogger("uvicorn.access").addFilter(_cortar_a_busca)
    logging.getLogger("uvicorn.error").addFilter(_calar_o_banco)
