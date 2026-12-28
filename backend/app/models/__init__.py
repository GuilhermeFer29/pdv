"""Tabelas. Toda tabela de negócio tem `loja_id`: os dados de uma loja nunca aparecem para outra."""
from app.models.acesso import Perfil, Store, User

__all__ = ["Perfil", "Store", "User"]
