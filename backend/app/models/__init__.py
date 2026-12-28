"""Tabelas. Toda tabela de negócio tem `loja_id`: os dados de uma loja nunca aparecem para outra."""
from app.models.acesso import Perfil, Store, User
from app.models.catalogo import Addon, Category, Product, RecipeItem, TipoProduto, Unidade
from app.models.estoque import StockMovement, TipoMovimento

__all__ = ["Addon", "Category", "Perfil", "Product", "RecipeItem", "StockMovement", "Store", "TipoMovimento", "TipoProduto", "Unidade", "User"]
