# Order: base do site, presa ao DESIGN.md

Who hurts: toda tela seguinte, que precisa das cores, letras e medidas do design sem ninguém copiar valores à mão
Now: não existe projeto do site; o `DESIGN.md` é só um documento
Want: projeto Vite + React + TypeScript + Tailwind em `frontend/`. O tema `src/styles/theme.css` é gerado do `DESIGN.md` por `npm run tema`. `src/styles/app.css` lê as classes só de `src/`, declara as duas fontes, uma classe `t-*` para cada estilo de texto do design e o foco visível. As fontes Rethink Sans e Chivo Mono ficam em `public/fonts/`, com as licenças, já sem a função `liga`, que trocava "(6)" por um número em círculo. `src/App.tsx` mostra só o nome do sistema
Proof: `frontend/tests/unidade/design.test.ts` monta o site e confere o CSS final: toda cor é uma cor do tema, e só entram arquivos do próprio site, com as duas fontes de `public/fonts/` sem a função `liga`. Confere também que o tema é igual ao que o `DESIGN.md` gera, que o `DESIGN.md` passa no verificador oficial, e que o código em `src/` não escreve cor (código, função ou desenho colorido), não usa `style` e não declara outro `@theme`. Medida que muda vem de um elemento como `<progress>`. A cor de cada elemento na tela é conferida no navegador a partir do pedido das primeiras peças
Don't: criar telas, componentes ou rotas; mudar o `DESIGN.md`
Expected risk: `high` é previsto: o pedido cria `package.json` e `theme.css`, que o classificador sempre marca
Size: under 400 lines (eram 300; o teste cresceu em três revisões), das quais 100 são o tema gerado, sem contar `package-lock.json`, as fontes e as licenças
