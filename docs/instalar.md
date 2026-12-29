# Instalar o PDV numa loja

Este manual é para quem vai pôr o sistema para funcionar. Não precisa saber programar: precisa abrir o terminal, copiar os comandos daqui e ler o que aparece.

O sistema inteiro fica em **um** computador. O balcão, o tablet da cozinha e os outros aparelhos só abrem o endereço dele no navegador.

## 1. O que é preciso ter

- Um computador com Linux que fique ligado enquanto a loja estiver aberta, com 5 GB livres no disco.
- O **Docker**, na versão 25 ou mais nova. Siga a [página oficial](https://docs.docker.com/engine/install/) para o seu Linux.
- Internet para instalar e para atualizar. Para vender, não precisa.

Depois de instalar o Docker, rode uma vez:

```bash
sudo systemctl enable --now docker    # liga o Docker agora e toda vez que o computador ligar
sudo usermod -aG docker "$USER"       # deixa o seu usuário usar o Docker
```

Saia da sua conta no computador e entre de novo, para o segundo comando valer.

## 2. Instalar

Ponha a pasta do sistema num lugar que não vai mudar, como a sua pasta pessoal. Abra o terminal dentro dela e rode:

```bash
./instalar.sh
```

Na primeira vez leva alguns minutos. No meio, ele pergunta o nome da loja, e o nome, o e-mail e a senha do dono. A senha não aparece enquanto você digita, e é assim mesmo.

No fim, ele mostra dois endereços: um para usar neste computador e outro para os aparelhos da loja. Abra o primeiro no navegador e entre com o e-mail e a senha do dono. As outras pessoas o dono cadastra na tela **Loja**.

**Guarde bem o arquivo `instalacao.env`**, que aparece na pasta. Ele tem as senhas internas do sistema. Não mande a ninguém e não apague. Uma cópia num pen drive guardado resolve se ele se perder.

Se ele disser que a porta 8080 já está em uso, escolha outro número: `PORTA=8090 ./instalar.sh`.

## 3. O tablet da cozinha

1. Ligue o tablet no **mesmo Wi-Fi** do computador.
2. Abra no navegador o endereço que o `instalar.sh` mostrou para a rede da loja, parecido com `http://192.168.0.15:8080`.
3. Entre com um usuário de perfil **Cozinha**.
4. Toque em **Ligar som**. O navegador só deixa o som sair depois de um toque, então faça isso toda vez que abrir a tela.
5. Nas configurações do tablet, ponha a tela para **nunca apagar** e deixe o aparelho na tomada. O sistema só consegue manter a tela acesa sozinho quando o endereço começa com `https`, ou no próprio computador onde está instalado.

Três cuidados:

- **O endereço pode mudar** quando o roteador reinicia. Peça a quem cuida da internet da loja para reservar um endereço fixo para o computador.
- O navegador escreve **"Não seguro"** ao lado do endereço. É porque a conversa entre os aparelhos não vai embaralhada. Por isso, não dê a senha desse Wi-Fi aos clientes: crie uma rede só para eles.
- Se o tablet não abrir a página e o computador abrir, confira se os dois estão na mesma rede.

## 4. Desligar e ligar

Pode desligar o computador normalmente. Quando ele liga, o sistema volta sozinho em cerca de um minuto, **desde que estivesse ligado antes**. Se ele não voltar, rode `./instalar.sh`: os dados continuam lá. Isso acontece em dois casos: alguém tinha desligado o sistema com o comando abaixo, ou a luz caiu no meio de uma restauração. O `./instalar.sh` pode precisar de internet; se ela não estiver funcionando, use o comando de ligar abaixo.

Para desligar só o sistema, e ligar de novo:

```bash
docker compose -p pdv-loja stop
docker compose -p pdv-loja start banco sistema backup
```

## 5. Atualizar

1. Troque os arquivos da pasta pelos da versão nova, **sem apagar** o `instalacao.env` nem a pasta `backups`.
2. Rode `./instalar.sh` de novo, com a loja fechada.

Ele faz um backup antes, atualiza e liga. Os dados e as senhas continuam os mesmos.

Se a versão nova não subir, ele mostra o motivo e o comando para voltar, já com o nome do backup certo:

1. Ponha de volta na pasta os arquivos da versão anterior, outra vez sem apagar o `instalacao.env` nem a pasta `backups`.
2. Rode o comando que ele mostrou, parecido com `./restaurar.sh ./backups/pdv-2026-12-29-101500.dump`.

Se a mensagem trouxer também a data do backup, confira: ele precisa ser de antes **desta** atualização, e não de uma antiga que falhou.

Só trocar os arquivos e rodar o `./instalar.sh` pode não bastar: a versão nova já pode ter mudado as tabelas, e a anterior não as entende.

## 6. Backup

O sistema faz uma cópia inteira dos dados **todo dia, às 3 da manhã**. Se o computador estava desligado, faz quando ligar. As cópias ficam na pasta `backups`, com a data no nome, como `pdv-2026-12-29-030000.dump`, e ele guarda as 30 mais novas.

**Confira se a data e a hora do computador estão certas.** É por elas que o sistema sabe qual cópia é a mais nova. As cópias que ficaram com data no futuro, de quando o relógio esteve adiantado, ele não apaga: quem decide é você.

O dono vê na tela **Loja** quando foi a última. Se passar de dois dias sem cópia, aparece um aviso ali.

**Leve uma cópia para fora do computador.** Se o disco queimar ou o computador for roubado, a pasta `backups` vai junto. Uma vez por semana, copie o arquivo mais novo para um pen drive que não fica na loja. O arquivo tem os dados dos clientes: guarde como guardaria um caderno com o telefone e o endereço de cada um.

Para usar outra pasta, como a de um segundo disco, troque a linha `PASTA_DE_BACKUP` no `instalacao.env` pelo caminho inteiro dela e rode `./instalar.sh`.

### Voltar para um backup

```bash
./restaurar.sh backups/pdv-2026-12-29-030000.dump
```

Ele confere o arquivo, explica o que vai acontecer e pede para você escrever uma palavra. Antes de mudar qualquer coisa, guarda uma cópia de como está agora e, no fim, diz como voltar atrás. Se algo der errado no caminho, nada muda.

Se você fechar o terminal, apertar Ctrl+C ou a conexão cair no meio, ele para e liga o sistema de novo sozinho. O que aconteceu fica escrito no arquivo `restaurar.log`, nesta pasta.

Se **faltar luz** no meio, ninguém liga o sistema de novo: quando o computador voltar, rode `./instalar.sh` (sem internet, veja a parte 4). Valem os dados de antes ou, se a luz caiu bem no fim, os do backup. Entre no sistema e confira. Se ainda for o de antes, comece a restauração de novo.

Cada vez que se restaura, os dados de antes também continuam guardados dentro do banco, ocupando espaço. Quem instalou pode apagar depois, com calma.

### O dono esqueceu a senha

Quem esquece a senha pede uma nova ao dono, que a cria na tela **Loja**. Se quem esqueceu foi o dono, e não há outro, abra um terminal na pasta do sistema e rode:

```bash
docker compose -p pdv-loja exec sistema python -m scripts.nova_senha
```

Ele pergunta o e-mail e a senha nova, que não aparece enquanto você digita, e diz se deu certo.

### O computador quebrou

1. No computador novo, siga os passos 1 e 2. Quando ele perguntar se quer criar a loja, responda **n**.
2. Rode `./restaurar.sh` com o arquivo que estava no pen drive.

As pessoas entram com as mesmas senhas de antes.

## 7. Na internet

**Este caminho ainda não foi testado num servidor de verdade.** Antes de usar com uma loja, faça uma instalação de teste, com um backup restaurado nela.

É o mesmo sistema, num servidor alugado, com o mesmo `./instalar.sh`. Muda isto:

- **Um domínio**, como `pdv.sualoja.com.br`, apontando para o servidor.
- **HTTPS, sempre.** Sem ele, as senhas passam abertas pela internet. Quem cuida disso é um programa que fica na frente do sistema. E o sistema não pode ficar aberto por fora dele: no `instalacao.env`, troque `ENDERECO=0.0.0.0` por `ENDERECO=127.0.0.1` e rode `./instalar.sh`. O firewall do servidor não basta, porque o Docker abre a porta por cima dele.
- **A cópia do backup em outro lugar.** Aqui é obrigatório: se a conta do servidor for encerrada, a pasta `backups` some junto.

Com HTTPS, a tela da cozinha também fica acesa sozinha.

Um exemplo com o [Caddy](https://caddyserver.com/docs/), que consegue e renova o certificado sozinho. Outro programa do mesmo tipo também serve:

```
# Arquivo /etc/caddy/Caddyfile
# Troque pelo seu domínio, que já precisa apontar para este servidor.
pdv.sualoja.com.br {
    # Recebe com HTTPS e passa ao sistema, que só atende dentro do próprio servidor.
    reverse_proxy 127.0.0.1:8080
}
```

E um para trazer as cópias, rodado todo dia no **seu** computador:

```bash
rsync -a usuario@pdv.sualoja.com.br:pdv/backups/ copias-do-pdv/
```

Um sistema só atende várias lojas, e uma não vê nada da outra. Para criar mais uma:

```bash
docker compose -p pdv-loja exec sistema python -m scripts.criar_loja
```

O backup é de todas juntas: restaurar volta todas ao mesmo dia.

## 8. Uma loja de demonstração

Para mostrar o sistema a alguém, neste computador. É a "Lanchonete Modelo", inventada, com um mês de vendas e uma fila de agora. Não há senha: quem abre escolhe se quer ver como dono, como atendente ou como cozinha.

**Ela nunca divide o banco com uma loja de verdade.** Ponha o sistema em **outra pasta**, só dela, e rode ali, com uma porta que esteja livre:

```bash
DEMONSTRACAO=sim PORTA=8090 ./instalar.sh
```

O projeto dela no Docker se chama `pdv-demonstracao`: use esse nome onde este manual diz `pdv-loja`.

As vendas são as dos trinta dias antes da instalação. Antes de cada apresentação, rode o comando que apaga o que foi mexido e recria tudo, com o "hoje" de hoje. Quem estava com a tela aberta entra de novo, com um toque:

```bash
docker compose -p pdv-demonstracao exec sistema python -m scripts.voltar_ao_inicio
```

Qualquer aparelho da mesma rede a abre, sem senha. Nela ninguém troca senhas, mexe nas pessoas nem muda o nome da loja. E escrever `DEMONSTRACAO=sim` numa loja que já existe não a transforma nem apaga nada: os comandos se recusam.

## 9. No Windows

Não há instalador para Windows, e este caminho **ainda não foi testado**. O sistema roda em Linux, e os comandos daqui não funcionam no terminal do Windows. O que deve servir é o Docker Desktop com o Ubuntu da loja da Microsoft (WSL): baixe a pasta **de dentro do Ubuntu** e rode tudo nele. Duas diferenças:

- O endereço para o tablet, que o `instalar.sh` mostra, sai errado. Use o número que o Windows mostra em Configurações, Rede e Internet, Propriedades, "Endereço IPv4".
- O Docker Desktop precisa estar marcado para abrir junto com o Windows, e só abre depois que alguém entra na conta.

## 10. Se algo der errado

| O que aparece | O que fazer |
|---|---|
| "O Docker está instalado, mas não respondeu" | Rode os dois comandos do passo 1, saia da conta e entre de novo |
| "A porta 8080 já é usada por outro programa" | `PORTA=8090 ./instalar.sh` |
| "Não consigo usar a pasta de backup" | O disco dela pode estar desligado. Ligue e rode de novo. Se a pasta ficou de outro dono: `sudo chown -R "$USER" backups` |
| A tela **Loja** avisa que falta backup | `docker compose -p pdv-loja logs --tail 20 backup` mostra o motivo. Quase sempre é disco cheio ou desligado |
| "Falta o arquivo instalacao.env" | Traga de volta a cópia que você guardou. Se ela se perdeu, veja abaixo |
| O computador ligou e o sistema não voltou | `./instalar.sh` (sem internet, veja a parte 4) |
| "O sistema não subiu", depois de atualizar | Siga os dois passos que ele mostra, os mesmos da parte 5 |
| O sistema não abre | `docker compose -p pdv-loja logs --tail 50 sistema` mostra o motivo. Mande essas linhas a quem instalou |

**Perdi o `instalacao.env`.** Os dados continuam lá. Faça uma cópia, desligue o sistema antigo e instale um novo ao lado, com ela:

```bash
docker compose -p pdv-loja exec backup bash /copiar.sh agora
docker compose -p pdv-loja stop
COMPOSE_PROJECT_NAME=pdv-loja2 ./instalar.sh    # responda n quando perguntar da loja
./restaurar.sh backups/pdv-…                    # o arquivo que o primeiro comando mostrou
```

Daí em diante, onde este manual diz `pdv-loja`, use `pdv-loja2`.
