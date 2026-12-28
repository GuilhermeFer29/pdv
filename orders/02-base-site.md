# Order: base do site, presa ao DESIGN.md

Who hurts: toda tela seguinte, que precisa das cores, letras e medidas do design sem ninguém copiar valores à mão
Now: não existe projeto do site; o `DESIGN.md` é só um documento
Want: projeto Vite + React + TypeScript + Tailwind em `frontend/`. O tema `src/styles/theme.css` é gerado do `DESIGN.md` por `npm run tema`. `src/styles/app.css` declara as duas fontes, uma classe `t-*` para cada estilo de texto do design e o foco visível. As fontes Rethink Sans e Chivo Mono ficam em `public/fonts/`, com as licenças, já sem a função `liga`, que trocava "(6)" por um número em círculo. `src/App.tsx` mostra só o nome do sistema
Proof: `frontend/tests/unidade/design.test.ts` confere que o tema é igual ao que o `DESIGN.md` gera, que o `DESIGN.md` passa no verificador oficial, que não há cor escrita à mão (código, função de cor, nome ou classe da paleta do Tailwind) nem outro `@theme` em `src/`, que o CSS só usa as fontes de `public/fonts/` e que nenhuma delas tem a função `liga`
Don't: criar telas, componentes ou rotas; mudar o `DESIGN.md`
Expected risk: `high` é previsto: o pedido cria `package.json` e `theme.css`, que o classificador sempre marca
Size: under 350 lines (eram 300; o teste cresceu na revisão), sem contar `package-lock.json`, as fontes e as licenças
