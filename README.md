# Apuração Mega-Sena

Interface web (React, mobile first) para conferir os jogos da Mega-Sena contra o resultado do sorteio. O acesso exige login.

## Configuração

```bash
npm install
cp .env.example .env                       # defina APP_USER, APP_PASSWORD e SESSION_SECRET
cp data/jogos.example.json data/jogos.json # coloque seus jogos aqui
```

`.env` e `data/jogos.json` estão no `.gitignore` e **não** são versionados.

### Formato de `data/jogos.json`

Os jogos são organizados por bolão, e cada bolão tem sua própria lista de jogos:

```json
{
  "boloes": [
    {
      "nome": "Bolão da empresa",
      "jogos": [
        [4, 12, 23, 35, 47, 58],
        [1, 9, 17, 28, 39, 60]
      ]
    },
    {
      "nome": "Meus jogos",
      "jogos": [
        { "nome": "Surpresinha", "numeros": [2, 11, 19, 33, 41, 55] }
      ]
    }
  ]
}
```

- Cada jogo pode ser só a lista de números ou `{ "nome", "numeros" }` (sem nome, vira "Jogo 1", "Jogo 2"...).
- Cada jogo tem de 6 a 20 números entre 1 e 60.
- O formato simples `{ "jogos": [...] }` também é aceito e vira um único grupo, "Meus jogos".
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
   - `APP_USER` e `APP_PASSWORD`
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
- Servidor: Faz o login comparando com o `.env`, cria um cookie de sessão httpOnly assinado (expira em 12h) e só entrega os jogos (`/api/jogos`) para quem está autenticado. Após 5 tentativas erradas, o IP fica bloqueado por 5 minutos.
- `src/`: React. Informe os 6 números sorteados tocando no volante ou digitando (ex.: `04 12 23 35 47 58`). Os jogos aparecem agrupados por bolão (cada grupo pode ser recolhido), ordenados por acertos, com destaque para Sena, Quina e Quadra.
