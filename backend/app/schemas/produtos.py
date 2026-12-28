"""O que entra e o que sai nas rotas de categorias e de produtos."""
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.models import TipoProduto, Unidade
from app.schemas.base import Aparado, Texto


class CategoriaDados(BaseModel):
    nome: Aparado = Field(min_length=1, max_length=60)
    # Só número inteiro: `true` ou "2" não viram ordem.
    ordem: int = Field(ge=0, le=9999, strict=True)
    controla_estoque: bool = Field(strict=True)


class CategoriaSaida(BaseModel):
    id: int
    nome: str
    ordem: int
    controla_estoque: bool


# Em milésimos da unidade do ingrediente: maior que zero, até 999.999,999.
Quantidade = Annotated[int, Field(gt=0, le=999_999_999, strict=True)]


class ItemDeReceitaDados(BaseModel):
    ingrediente_id: int = Field(strict=True)
    quantidade: Quantidade


class ItemDeReceitaSaida(BaseModel):
    ingrediente_id: int
    quantidade: int


class AdicionalDados(BaseModel):
    nome: Aparado = Field(min_length=1, max_length=60)
    preco_centavos: int = Field(ge=0, le=99_999_999, strict=True)
    ingrediente_id: int | None = Field(default=None, strict=True)
    quantidade: Quantidade | None = None


class AdicionalSaida(BaseModel):
    nome: str
    preco_centavos: int
    ingrediente_id: int | None
    quantidade: int | None


# Só algarismos, de 4 a 14. É texto: os zeros à esquerda contam.
CodigoDeBarras = Annotated[Texto, Field(pattern="^[0-9]{4,14}$")]
# De 0 a R$ 999.999,99, como o preço.
Custo = Annotated[int, Field(ge=0, le=99_999_999, strict=True)]


class ProdutoDados(BaseModel):
    """Só a categoria, o código de barras, o custo e os campos fiscais podem faltar. O resto vem sempre: alterar troca o cadastro inteiro, e um campo esquecido não vira zero."""

    nome: Aparado = Field(min_length=1, max_length=120)
    categoria_id: int | None = Field(default=None, strict=True)
    codigo_de_barras: CodigoDeBarras | None = None
    # De 0 a R$ 999.999,99.
    preco_centavos: int = Field(ge=0, le=99_999_999, strict=True)
    custo_centavos: Custo | None = None
    unidade: Unidade
    tipo: TipoProduto
    # Em milésimos da unidade, até 999.999,999.
    estoque_minimo: int = Field(ge=0, le=999_999_999, strict=True)
    vendavel: bool = Field(strict=True)
    ativo: bool = Field(strict=True)
    remocoes: list[Annotated[Aparado, Field(min_length=1, max_length=40)]] = Field(max_length=20)
    # Só o composto tem receita; qualquer produto pode ter adicionais.
    receita: list[ItemDeReceitaDados] = Field(max_length=40)
    adicionais: list[AdicionalDados] = Field(max_length=40)
    # Só algarismos, na quantidade exata de cada código.
    ncm: Texto | None = Field(default=None, pattern="^[0-9]{8}$")
    cest: Texto | None = Field(default=None, pattern="^[0-9]{7}$")
    origem: Texto | None = Field(default=None, pattern="^[0-8]$")
    csosn: Texto | None = Field(default=None, pattern="^[0-9]{3,4}$")
    cclasstrib: Texto | None = Field(default=None, pattern="^[0-9]{6}$")


class ProdutoAlterar(ProdutoDados):
    """Ao alterar, o código de barras e o custo vêm sempre, nem que seja nulo: esquecidos, seriam apagados sem ninguém perceber."""

    codigo_de_barras: CodigoDeBarras | None
    custo_centavos: Custo | None


# Sem `loja_id`: a loja nunca sai na resposta. E sem o custo, que é só do dono.
class ProdutoSaida(BaseModel):
    id: int
    nome: str
    categoria_id: int | None
    codigo_de_barras: str | None
    preco_centavos: int
    unidade: Unidade
    tipo: TipoProduto
    controla_estoque: bool
    estoque_minimo: int
    # Quantas unidades inteiras ainda dá para vender. Nulo: sem limite, porque a categoria não controla estoque ou porque nada do que ele gasta é controlado e teve movimento.
    disponivel: int | None
    situacao: Literal["ok", "acabando", "esgotado"]
    vendavel: bool
    ativo: bool
    remocoes: list[str]
    receita: list[ItemDeReceitaSaida]
    adicionais: list[AdicionalSaida]
    ncm: str | None
    cest: str | None
    origem: str | None
    csosn: str | None
    cclasstrib: str | None


class ProdutoDoDono(ProdutoSaida):
    custo_centavos: int | None
