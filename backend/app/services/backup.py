"""Quando foi a última cópia do banco. Quem as faz é o serviço de backup (`instalacao/copiar.sh`): a API só lê os nomes na pasta."""
import logging
from datetime import datetime, timedelta
from pathlib import Path

from app.schemas.loja import BackupSaida
from app.services.pedidos import BRASILIA

logger = logging.getLogger("app.backup")
# O nome que o serviço dá, no horário de Brasília, só depois que a cópia termina e é conferida.
NOME = "pdv-%Y-%m-%d-%H%M%S.dump"
SEM_COPIA = timedelta(days=2)


def _ler_nome(nome: str) -> datetime | None:
    try:
        return datetime.strptime(nome, NOME).replace(tzinfo=BRASILIA)
    except ValueError:
        return None


def ver_backup(pasta: Path | None, agora: datetime) -> BackupSaida | None:
    """Sem pasta configurada, como em desenvolvimento, não há o que dizer."""
    if pasta is None:
        return None
    try:
        lidos = [_ler_nome(arquivo.name) for arquivo in pasta.iterdir()]
    except OSError as erro:
        # A pasta que sumiu não derruba a tela: vira o aviso de que falta cópia.
        logger.warning("Não foi possível ler a pasta de backup: %s", erro)
        lidos = []
    # Uma cópia com data de amanhã é de um relógio que esteve errado, e esconderia o atraso.
    ultima = max((momento for momento in lidos if momento and momento <= agora), default=None)
    return BackupSaida(ultima=ultima, atrasado=ultima is None or agora - ultima > SEM_COPIA)
