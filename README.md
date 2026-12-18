# Apuração Mega-Sena

Interface web (React, mobile first) para conferir os jogos da Mega-Sena contra o resultado do sorteio. O acesso exige login.

## Configuração

```bash
npm install
cp .env.example .env                       # defina APP_USER, APP_PASSWORD e SESSION_SECRET
cp data/jogos.example.json data/jogos.json # coloque seus jogos aqui
```

`.env` e `data/jogos.json` estão no `.gitignore` e **não** são versionados.

### Usuários

Cada usuário entra com a própria senha e vê **somente os próprios bolões e jogos**. No `.env`:

```bash
APP_USERS=jonas,elizete
APP_PASSWORD_JONAS=senha-do-jonas
APP_PASSWORD_ELIZETE=senha-da-elizete
```

- A senha de cada usuário fica em `APP_PASSWORD_<USUARIO EM MAIÚSCULAS>`.
- O login não diferencia maiúsculas/minúsculas no nome do usuário (`Elizete` = `elizete`).
- Remover um usuário do `.env` encerra a sessão dele na hora.
- O formato antigo (`APP_USER` + `APP_PASSWORD`) continua aceito e conta como mais um usuário.

### Formato de `data/jogos.json`

Os jogos ficam separados por usuário em `usuarios` (a chave é o nome do usuário de `APP_USERS`), e cada um tem seus bolões:

```json
{
  "usuarios": {
    "jonas": {
      "boloes": [
        { "nome": "Bolão da empresa", "jogos": [[4, 12, 23, 35, 47, 58], [1, 9, 17, 28, 39, 60]] }
      ]
    },
    "elizete": {
      "boloes": [
        { "nome": "Bolão família", "jogos": [{ "nome": "Aposta da vó", "numeros": [5, 10, 15, 20, 25, 30] }] }
      ]
    }
  }
}
```

- Cada jogo pode ser só a lista de números ou `{ "nome", "numeros" }` (sem nome, vira "Jogo 1", "Jogo 2"...).
- Cada jogo tem de 6 a 20 números entre 1 e 60.
- Um usuário que não aparece em `usuarios` simplesmente não vê nenhum jogo.
- Um bolão que é de duas pessoas precisa ser repetido em cada uma delas.
- Se houver um único usuário, o arquivo pode ficar sem `usuarios` (direto `{ "boloes": [...] }`).
- O arquivo é relido a cada carregamento, então dá para editar sem reiniciar (use o botão **Recarregar**).

## Rodando

```bash
npm run dev     # desenvolvimento (Vite com hot reload) em http://localhost:3000
npm run build   # gera o frontend em dist/
npm start       # produção: serve dist/ + API
```

## Deploy na Vercel

O `data/jogos.json` não vai para o git, então na Vercel os jogos ficam numa **variável de ambiente**, `JOGOS_JSON`, com o conteúdo inteiro do arquivo.

1. Importe o repositório na Vercel (o preset **Vite** é detectado sozinho; as rotas da pasta `api/` viram funções serverless).
2. Em **Settings → Environment Variables**, crie:
   - `APP_USERS` e uma `APP_PASSWORD_<USUARIO>` para cada usuário
   - `SESSION_SECRET`: obrigatório na Vercel. Gere com `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`
   - `JOGOS_JSON`: cole o conteúdo de `data/jogos.json`
3. Faça um novo deploy (mudanças em variáveis só valem a partir do próximo deploy).

Pela CLI, dá para enviar o arquivo direto, sem copiar e colar:

```bash
npx vercel env add JOGOS_JSON production < data/jogos.json
npx vercel --prod
```

Para atualizar os jogos depois, edite a variável (ou `vercel env rm JOGOS_JSON production` + `add` de novo) e refaça o deploy.
O `.vercelignore` impede que `.env` e `data/jogos.json` sejam enviados num deploy feito pela CLI.

> Localmente, se `JOGOS_JSON` estiver definida ela tem prioridade sobre o arquivo.

## Como funciona

- `server/core.js`: lógica compartilhada (login, sessão, leitura dos jogos). `server/index.js` é o servidor Express local e `api/*.js` são as funções da Vercel; ambos usam o core.
- Servidor: Faz o login comparando com os usuários do `.env`, cria um cookie de sessão httpOnly assinado (expira em 12h) e só entrega (`/api/jogos`) os jogos do usuário da sessão. Após 5 tentativas erradas, o IP fica bloqueado por 5 minutos.
- `src/`: React. Informe os 6 números sorteados tocando no volante ou digitando (ex.: `04 12 23 35 47 58`). Os jogos aparecem agrupados por bolão (cada grupo pode ser recolhido), ordenados por acertos, com destaque para Sena, Quina e Quadra.
