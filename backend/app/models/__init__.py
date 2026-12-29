"""Tabelas. Toda tabela de negócio tem `loja_id`: os dados de uma loja nunca aparecem para outra."""
from app.models.acesso import Perfil, RefusedLogin, Store, User
from app.models.caixa import CashMovement, CashRegister, FormaPagamento, Payment, TipoMovimentoCaixa
from app.models.catalogo import Addon, Category, Product, RecipeItem, TipoProduto, Unidade
from app.models.clientes import Address, Customer
from app.models.estoque import StockMovement, TipoMovimento
from app.models.pedidos import Order, OrderItem, OrderStep, Pagamento, Preparo, TipoPedido

__all__ = [
    "Addon", "Address", "CashMovement", "CashRegister", "Category", "Customer", "FormaPagamento", "Order", "OrderItem", "OrderStep", "Pagamento", "Payment", "Perfil", "Preparo", "Product", "RecipeItem", "RefusedLogin", "StockMovement", "Store", "TipoMovimento", "TipoMovimentoCaixa", "TipoPedido", "TipoProduto", "Unidade", "User",
]
