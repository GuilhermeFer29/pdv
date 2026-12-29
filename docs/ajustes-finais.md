# Ajustes finais

Notas opcionais das revisões, para resolver juntas no último pedido da fase 2. Nada aqui impede o uso. Quem resolver uma apaga a linha.

## API

- As listas ordenam pelo código da letra: "Água" aparece depois de "Zebra".
- A busca de clientes (`?busca=`) deixa nome e telefone no registro de acesso, e um erro do banco pode registrar os dados enviados.
- Dois donos podem desativar um ao outro ao mesmo tempo, e a loja fica sem dono.
- Trocar os telefones de dois clientes entre si, ao mesmo tempo, pode travar uma das duas gravações.

- O segredo das sessões aceita 32 espaços em branco.
- Nenhum teste percebe se alguém liberar outro algoritmo de assinatura da sessão (HS384 ou HS512).
- Uma lista de produtos lida no meio de uma gravação pode mostrar aquele produto pela metade, uma vez.
- Quem sabe o e-mail de alguém pode atrasar uma entrada nova dessa pessoa, errando a senha de propósito.
- Produto composto numa categoria que controla estoque, com ingredientes que não controlam: a mensagem manda lançar nos ingredientes, que também recusam.
- Nenhum teste percebe se a resposta de um produto alterado durante a troca do controle da categoria vier desatualizada (`services/estoque.py`, `populate_existing`).

- Com muitas estações abertas, duas podem cair na mesma porta de teste; a segunda falha dizendo que a porta está em uso.

## Telas

- Um `aria-describedby` passado de fora para o `TextField` desliga o texto do erro.
- A fileira de categorias numa linha só, com rolagem, ainda não é conferida na venda.
- A letra do título do cartão e do rótulo do campo não é conferida.
- Uma janela precisa ficar montada na tela, mudando só o `open`, para devolver o foco.
- Um e-mail com apóstrofo, como `joana.d'avila@gmail.com`, é recusado pela tela de pessoas, e a API o aceita. E o e-mail que só a API recusa é dito acima do botão, e não embaixo do campo.
- No cupom, um tab dentro da observação empurra a linha além do papel, e uma palavra maior que a linha pode ser cortada no meio de um emoji (`cupom.ts`).
- Ao retomar uma entrega interrompida, a mensagem pede o endereço de novo, mas não lembra de conferir a taxa, que pode ser de outro lugar.
- Num produto com 40 ingredientes, uma recusa da API sobre a receita não aparece, porque o campo que a mostraria some (`acharCampo`, em `Composicao.tsx`).
- Na venda, a barra da fila não diz quais pedidos ainda falta receber. A tela da fila diz.
- Na contagem de estoque, se algo é vendido com a janela aberta, a diferença que a pessoa leu não é a que fica gravada.
- Quando a resposta de um cadastro se perde, a janela diz "Não foi salvo", e pode ter sido. Tentar de novo não duplica nada.
- Se a sessão vence no meio de um cancelamento, de um pagamento com troco ou dividido, ou ao abrir o caixa de dentro do pagamento, o que estava digitado naquela janela se perde. As outras janelas voltam preenchidas.
- O bloco de produto com o selo "Acabando" precisa de cerca de 170 px: em 1366 px cabem 4 colunas, e não as 5 do `DESIGN.md`.
