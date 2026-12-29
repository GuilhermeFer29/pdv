from datetime import UTC, datetime, timedelta

import jwt
import pytest
from pydantic import ValidationError

from app.config import Settings, get_settings
from app.security import ALGORITMO, VALIDADE, TokenError, create_access_token, decode_access_token, hash_password, verify_password
from tests.conftest import conferir_banco_de_teste


def test_senha_e_guardada_embaralhada_e_so_a_certa_confere():
    guardada = hash_password("pão-de-queijo-7")

    assert guardada.startswith("$argon2id$") and "queijo" not in guardada
    assert verify_password("pão-de-queijo-7", guardada)
    assert not verify_password("pao-de-queijo-7", guardada)
    for estragada in ("", "texto que não é uma senha embaralhada", "$argon2id$cortada"):
        assert not verify_password("pão-de-queijo-7", estragada)


def test_a_mesma_senha_nunca_fica_igual_duas_vezes():
    assert hash_password("senha-de-teste") != hash_password("senha-de-teste")


def test_sessao_devolve_o_usuario_que_entrou_e_a_versao_da_sessao_dele():
    assert decode_access_token(create_access_token(42)) == (42, 0)
    assert decode_access_token(create_access_token(42, 7)) == (42, 7)


def test_sessao_vale_doze_horas_e_depois_vence():
    quase_no_fim = datetime.now(UTC) - VALIDADE + timedelta(minutes=1)
    vencida = datetime.now(UTC) - VALIDADE - timedelta(minutes=1)

    assert VALIDADE == timedelta(hours=12)
    assert decode_access_token(create_access_token(42, agora=quase_no_fim)) == (42, 0)
    with pytest.raises(TokenError):
        decode_access_token(create_access_token(42, agora=vencida))


@pytest.mark.filterwarnings("ignore::jwt.warnings.InsecureKeyLengthWarning")
@pytest.mark.parametrize(
    "caso",
    ["texto qualquer", "outro segredo", "sem validade", "sem usuário", "usuário que não é número", "sem assinatura", "HS384", "HS512"],
)
def test_recusa_sessao_falsa(caso):
    segredo = get_settings().jwt_secret
    daqui_a_pouco = datetime.now(UTC) + timedelta(minutes=5)
    falsas = {
        "texto qualquer": "falso",
        "outro segredo": jwt.encode({"sub": "42", "exp": daqui_a_pouco}, "x" * 40, algorithm=ALGORITMO),
        "sem validade": jwt.encode({"sub": "42"}, segredo, algorithm=ALGORITMO),
        "sem usuário": jwt.encode({"exp": daqui_a_pouco}, segredo, algorithm=ALGORITMO),
        "usuário que não é número": jwt.encode({"sub": "dono", "exp": daqui_a_pouco}, segredo, algorithm=ALGORITMO),
        "sem assinatura": jwt.encode({"sub": "42", "exp": daqui_a_pouco}, None, algorithm="none"),
        # Com o segredo certo: quem escolhe o algoritmo é a API, e não quem manda a sessão.
        "HS384": jwt.encode({"sub": "42", "exp": daqui_a_pouco}, segredo, algorithm="HS384"),
        "HS512": jwt.encode({"sub": "42", "exp": daqui_a_pouco}, segredo, algorithm="HS512"),
    }

    with pytest.raises(TokenError):
        decode_access_token(falsas[caso])


def test_api_nao_sobe_com_segredo_curto_ou_ausente(monkeypatch):
    with pytest.raises(ValidationError):
        Settings(jwt_secret="curto", _env_file=None)
    # Os espaços das pontas não contam para o tamanho, e o que serve é guardado como veio: outra letra derrubaria as sessões abertas.
    for fraco in (" " * 40, "\t\n" * 20, "x" * 31 + " " * 9):
        with pytest.raises(ValidationError):
            Settings(jwt_secret=fraco, _env_file=None)
    assert Settings(jwt_secret=" " + "x" * 32, _env_file=None).jwt_secret == " " + "x" * 32
    monkeypatch.delenv("JWT_SECRET")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


@pytest.mark.parametrize("nome", ["pdv", "postgres", "producao_pdv_teste", "pdv_teste; drop database pdv"])
def test_testes_recusam_banco_que_nao_e_de_teste(nome):
    with pytest.raises(RuntimeError):
        conferir_banco_de_teste(nome)


def test_testes_aceitam_os_bancos_de_teste():
    assert conferir_banco_de_teste("pdv_teste") == "pdv_teste"
    assert conferir_banco_de_teste("pdv_teste_antes") == "pdv_teste_antes"
