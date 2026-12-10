# iptv10reais: como publicar no Cloudflare (grátis, sem domínio próprio)

O projeto já traz o `wrangler.jsonc`, que diz ao Cloudflare para publicar a pasta `dist`.

1. Suba esta pasta para um repositório no GitHub (sem `node_modules`).
2. No Cloudflare: Workers & Pages > Create application > **Continue with GitHub** e escolha o repositório.
3. Configuração do build:
   - Project name: `iptv10reais`
   - Build command: `npm install && npm run build`
   - Deploy command: `npx wrangler deploy`
   - Root directory: deixe em branco
4. Clique em Deploy. O site fica em um endereço `iptv10reais.SEU-USUARIO.workers.dev`.

Observações:
- Neste modo a pasta `functions/` (agenda de eventos e sitemap) não roda. O player funciona sem ela.
- O endereço `.workers.dev` aparece no painel depois do deploy. Troque `iptv10reais.pages.dev` por ele
  em `index.html`, `public/sitemap.xml` e `public/robots.txt` (só afeta buscadores e prévias de link).

## Antes de divulgar
- `src/landing/config.ts`: preencha e-mail de contato, responsável e endereço do site.
- As páginas /privacidade, /termos, /conteudo, /exclusao-de-dados e /suporte vieram do projeto
  original e falam de aplicativos que o iptv10reais não tem. Revise `src/landing/Legal.tsx`.
