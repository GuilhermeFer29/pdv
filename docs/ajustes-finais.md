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
- A conferência do design não pega um `.svg` colorido importado, um desenho colorido direto no `index.html` nem uma fonte chamada pelo nome.
- Uma janela precisa ficar montada na tela, mudando só o `open`, para devolver o foco.
- No teclado numérico, Enter repete a tecla em foco em vez de concluir.
- O bloco de produto com o selo "Acabando" precisa de cerca de 170 px: em 1366 px cabem 4 colunas, e não as 5 do `DESIGN.md`.
- A barra da fila precisa de `relative`, para o texto do leitor de tela não criar rolagem.
- Tocar num produto esgotado precisa explicar o motivo.
