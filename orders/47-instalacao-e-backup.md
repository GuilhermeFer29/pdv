# Order: instalar com um comando, no computador da loja ou na internet, com backup todo dia

Who hurts: quem leva o sistema a uma loja e hoje precisa de três terminais, do Node e do Python; o dono da loja, que perderia tudo se o disco queimasse; e o próprio dono do projeto, que quer os dois jeitos: privado, num computador, e hospedado (decisão de 29/12/2026)
Now: o README ensina a subir para desenvolver. Não há como criar uma loja de verdade: só a "Lanchonete Modelo". Não há backup
Want: cinco coisas.
1. **Uma peça só.** A API entrega também o site já montado, no mesmo endereço, e um `Dockerfile` junta os dois. Em `docker-compose.instalacao.yml`, o sistema, o banco e o backup, cada um voltando sozinho quando o computador liga. O banco não fica aberto para a rede
2. **`./instalar.sh`** confere se há Docker, cria o arquivo de configuração com segredos sorteados (sem mostrá-los, legível só por quem instalou), sobe tudo, cria as tabelas e termina dizendo o endereço: no próprio computador e, para o tablet da cozinha, na rede da loja. Rodar de novo atualiza para a versão nova, com um backup antes, e não troca segredo nem perde dado
3. **`scripts.criar_loja`** cria uma loja de verdade com o dono dela, perguntando nome da loja, nome, e-mail e senha, sem mostrar a senha. `instalar.sh` o chama quando o banco está vazio
4. **Backup.** Todo dia, de madrugada, e antes de cada atualização, uma cópia inteira do banco numa pasta do computador, guardando as 30 últimas. O computador desligado na hora faz a cópia quando liga. `./restaurar.sh <arquivo>` mostra o que vai acontecer, pede confirmação por escrito, guarda antes uma cópia do estado de agora e restaura. O painel da loja diz quando foi o último backup, e avisa o dono se passou de dois dias
5. **`docs/instalar.md`**, para quem não programa: o que precisa ter, os passos, como pôr o tablet da cozinha (a tela acesa e o som precisam de HTTPS ou do próprio aparelho), como atualizar, como restaurar, e o que muda na internet: domínio, HTTPS, e a cópia do backup em outro lugar
Na internet é a mesma peça, atrás de HTTPS. Nada é publicado, contratado nem enviado para fora por este pedido
Proof: `backend/tests/test_instalacao.py` confere a API entregando o site sem esconder um erro da API, `criar_loja` e o aviso de backup. `factory` não muda: a prova da instalação é à mão, registrada no cartão: instalar do zero em pastas e portas próprias, vender, desligar, ligar, atualizar, restaurar o backup num banco vazio e conferir que os números são os mesmos
Don't: publicar em servidor; contratar serviço; mandar backup para fora do computador; instalador para Windows sem Docker; atualização automática; mexer no banco `pdv` nem no contêiner `pdv-db` do dono
Expected risk: `high` é previsto: configuração, segredos, migração na subida e backup
Size: under 900 lines
