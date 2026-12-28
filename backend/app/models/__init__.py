"""Tabelas. Toda tabela de negócio tem `loja_id`: os dados de uma loja nunca aparecem para outra."""
from app.models.acesso import Perfil, RefusedLogin, Store, User
from app.models.catalogo import Addon, Category, Product, RecipeItem, TipoProduto, Unidade
from app.models.clientes import Address, Customer
from app.models.estoque import StockMovement, TipoMovimento

__all__ = [
    "Addon", "Address", "Category", "Customer", "Perfil", "Product", "RecipeItem", "RefusedLogin", "StockMovement", "Store", "TipoMovimento", "TipoProduto", "Unidade", "User",
]
