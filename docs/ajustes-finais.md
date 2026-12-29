# Ajustes finais

Notas opcionais das revisões, para resolver juntas no último pedido da fase 2. Nada aqui impede o uso. Quem resolver uma apaga a linha.

## API

- Trocar os telefones de dois clientes entre si, ao mesmo tempo, pode travar uma das duas gravações.
- Uma lista de produtos lida no meio de uma gravação pode mostrar aquele produto pela metade, uma vez.
- Quem sabe o e-mail de alguém pode atrasar uma entrada nova dessa pessoa, errando a senha de propósito. No cancelamento, cinco erros do atendente fazem o mesmo com o dono.
- Produto composto numa categoria que controla estoque, com ingredientes que não controlam: a mensagem manda lançar nos ingredientes, que também recusam.
- Nenhum teste percebe se a resposta de um produto alterado durante a troca do controle da categoria vier desatualizada (`services/estoque.py`, `populate_existing`).
- Nenhum teste conta as consultas dos últimos pedidos do cliente nem as dos mais vendidos, que filtram pela hora do pedido, sem índice.
- Uma correção antiga de pagamento que chega atrasada, depois de outra, volta à forma anterior.
- Tentando sangrias cada vez menores dá para estimar quanto há na gaveta antes de contar. Cada uma que entra fica gravada.
- O dono desativado enquanto a senha dele é conferida ainda autoriza aquele cancelamento, e o tempo da resposta pode dizer quais e-mails são de donos.
- As perdas e os cancelamentos do relatório vêm todos, sem limite de linhas, num período grande.
- Com muitas estações abertas, duas podem cair na mesma porta de teste; a segunda falha dizendo que a porta está em uso.

## Instalação

- Com o segundo disco desligado, a pasta de backup é criada no disco principal, sem avisar.
- Várias tentativas de atualizar no mesmo dia ocupam várias das 30 vagas de cópia.
- Rodado por outro usuário, o `instalar.sh` para num erro cru do `chmod`.
- O site montado não manda `X-Content-Type-Options` nem `frame-ancestors`.
- Dois `restaurar.sh`, ou um deles e o `instalar.sh`, podem rodar ao mesmo tempo: um `flock` evitaria.

## Telas

- Um `aria-describedby` passado de fora para o `TextField` desliga o texto do erro.
- Os movimentos do estoque ainda dizem só "Venda": a API já manda o número do pedido (`pedido_numero`).
- Com busca, a API devolve os clientes como no dicionário, e o comentário de `api/clientes.ts` ainda diz que o mais novo vem primeiro.
- Quando a busca de clientes falha, o navegador escreve o nome ou o telefone procurado no console: mandar a busca no corpo.
- Com o caixa aberto na virada da meia-noite, a soma de um dia do relatório não bate com o fechamento: dizer na tela ou no manual.
- As vendas de antes de o pedido guardar o custo aparecem como "sem custo no cadastro", mesmo que o cadastro já tivesse.
- Produtos de mesmo nome aparecem iguais na busca de ingrediente: mostrar a unidade.
- O aviso de tela parada fica verde quando já há outro aviso aberto (`repetir.ts`).
- A sangria sem resposta se perde ao fechar a aba, e não aparece em outra (`api/caixa.ts`).
- Na venda, o "+" e os adicionais não contam o ingrediente que acabou: só a API recusa.
- Na venda, com a janela do endereço aberta, o leitor de código põe produto no pedido por trás dela.
- Na venda em 360 × 640, com os campos da entrega, "Receber" fica abaixo da dobra.
- Na venda, um telefone que já tem dono não oferece escolher esse cliente.
- A venda interrompida guardada com defeito no navegador pode quebrar a tela (`vendaAberta.tsx`).
- Na lista do dia, o pedido atrasado aparece como "Preparando".
- O pedido cancelado não tem "Ver cupom": confirmar com o dono. E o cupom curto pede uma folha de 297 mm: testar numa impressora de verdade.
- Na cozinha, com zoom de 125% ou mais e três avisos ao mesmo tempo, os itens somem. Em pé, o tablet mostra só dois pedidos por vez.
- Na cozinha, a lista de itens que recebe o foco não tem nome para o leitor de tela.
- A fileira de categorias numa linha só, com rolagem, ainda não é conferida na venda.
- A letra do título do cartão e do rótulo do campo não é conferida.
- Uma janela precisa ficar montada na tela, mudando só o `open`, para devolver o foco.
- Um e-mail com apóstrofo, como `joana.d'avila@exemplo.com.br`, é recusado pela tela de pessoas, e a API o aceita. E o e-mail que só a API recusa é dito acima do botão, e não embaixo do campo.
- No cupom, um tab dentro da observação empurra a linha além do papel, e uma palavra maior que a linha pode ser cortada no meio de um emoji (`cupom.ts`).
- Ao retomar uma entrega interrompida, a mensagem pede o endereço de novo, mas não lembra de conferir a taxa, que pode ser de outro lugar.
- Num produto com 40 ingredientes, uma recusa da API sobre a receita não aparece, porque o campo que a mostraria some (`acharCampo`, em `Composicao.tsx`).
- Na venda, a barra da fila não diz quais pedidos ainda falta receber. A tela da fila diz.
- Na contagem de estoque, se algo é vendido com a janela aberta, a diferença que a pessoa leu não é a que fica gravada.
- Quando a resposta de um cadastro se perde, a janela diz "Não foi salvo", e pode ter sido. Tentar de novo não duplica nada.
- Se a sessão vence no meio de um cancelamento, de um pagamento com troco ou dividido, ou ao abrir o caixa de dentro do pagamento, o que estava digitado naquela janela se perde. As outras janelas voltam preenchidas.
- O bloco de produto com o selo "Acabando" precisa de cerca de 170 px: em 1366 px cabem 4 colunas, e não as 5 do `DESIGN.md`.
