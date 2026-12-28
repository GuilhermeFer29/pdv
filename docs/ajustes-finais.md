# Ajustes finais

Notas opcionais das revisões, para resolver juntas no último pedido da fase 2. Nada aqui impede o uso. Quem resolver uma apaga a linha.

## API

- As listas ordenam pelo código da letra: "Água" aparece depois de "Zebra".
- A busca de clientes (`?busca=`) deixa nome e telefone no registro de acesso, e um erro do banco pode registrar os dados enviados.
- Dois donos podem desativar um ao outro ao mesmo tempo, e a loja fica sem dono.
- Trocar os telefones de dois clientes entre si, ao mesmo tempo, pode travar uma das duas gravações.

## Telas

- No teclado numérico, Enter repete a tecla em foco em vez de concluir.
- O bloco de produto com o selo "Acabando" precisa de cerca de 170 px: em 1366 px cabem 4 colunas, e não as 5 do `DESIGN.md`.
- A barra da fila precisa de `relative`, para o texto do leitor de tela não criar rolagem.
- Tocar num produto esgotado precisa explicar o motivo.
