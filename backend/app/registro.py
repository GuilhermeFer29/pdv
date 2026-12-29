"""O que o registro do servidor não guarda: o nome, o telefone e o endereço de quem compra. Vale para quem sobe a API com `uvicorn app.main:app`, sem opção nenhuma."""
import logging
from collections.abc import Iterator
from traceback import format_tb

from sqlalchemy.exc import DBAPIError, PendingRollbackError


def _cortar_a_busca(registro: logging.LogRecord) -> bool:
    """Tira de cada acesso o que vem depois do `?`: a busca de clientes leva um nome ou um telefone."""
    if isinstance(registro.args, tuple):
        registro.args = tuple(parte.partition("?")[0] if isinstance(parte, str) else parte for parte in registro.args)
    return True


def _ate_o_banco(erro: BaseException | None) -> Iterator[BaseException]:
    """O erro e os que o causaram, até o do banco: o que vem depois dele é o mesmo erro, com os dados."""
    while erro is not None:
        yield erro
        if isinstance(erro, DBAPIError):
            return
        erro = erro.__cause__ or (None if erro.__suppress_context__ else erro.__context__)


def _contar(erro: BaseException) -> str:
    """O lugar do código e o motivo, sem os dados."""
    lugar = "".join(format_tb(erro.__traceback__))
    if not isinstance(erro, DBAPIError):
        return f"{lugar}{type(erro).__name__}: a mensagem não foi escrita, porque repete a do banco"
    original = erro.orig.__cause__ or erro.orig
    # O detalhe do PostgreSQL repete a linha recusada inteira, e por isso só a primeira parte é escrita.
    # Na família 22, a dos valores errados, até ela repete o valor. A conexão que caiu não tem família, e diz o que houve.
    familia_22 = (getattr(original, "sqlstate", None) or "").startswith("22")
    motivo = "um valor que não serve" if familia_22 else next(iter(original.args), "sem mensagem")
    return f"{lugar}{type(original).__name__}: {motivo}\n[SQL: {erro.statement}]"


def _calar_o_banco(registro: logging.LogRecord) -> bool:
    """Do erro do banco fica o lugar do código, o comando sem os valores e a regra que recusou. Um erro que não passou pelo banco continua inteiro."""
    erros = list(_ate_o_banco(registro.exc_info[1])) if registro.exc_info else []
    if any(isinstance(erro, DBAPIError | PendingRollbackError) for erro in erros):
        registro.exc_text = "\n".join(_contar(erro) for erro in reversed(erros))
        registro.exc_info = None
    return True


def calar_dados_de_cliente() -> None:
    # O uvicorn prepara o registro dele antes de carregar a API: os filtros postos aqui ficam.
    logging.getLogger("uvicorn.access").addFilter(_cortar_a_busca)
    logging.getLogger("uvicorn.error").addFilter(_calar_o_banco)
