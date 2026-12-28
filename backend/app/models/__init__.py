"""Tabelas. Toda tabela de negócio tem `loja_id`: os dados de uma loja nunca aparecem para outra."""
from app.models.acesso import Perfil, Store, User
from app.models.catalogo import Category, Product, Unidade

__all__ = ["Category", "Perfil", "Product", "Store", "Unidade", "User"]
