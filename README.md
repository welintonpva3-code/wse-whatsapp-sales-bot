# WhatsApp Sales Bot (API Oficial da Meta)

Sistema completo para receber webhooks da sua plataforma de vendas, entregar os dados de acesso do produto automaticamente pelo **WhatsApp Business Cloud API (Meta Oficial)** e atender os clientes via **chatbot interativo**.

## Recursos incluídos

- **Webhook multi-plataforma (`POST /webhook/sales/:provider`)**: pronto para `hotmart`, `kiwify`, `kirvano`, `cakto`, `eduzz`, `woocommerce`, `shopify` e `generic` (qualquer plataforma própria).
- **Idempotência automática**: não envia mensagens duplicadas caso a plataforma reenvie o mesmo pedido.
- **Normalização de telefone**: trata DDD, máscara e código do país (`55`) automaticamente.
- **Disparo Oficial da Meta**: usa **Template aprovado** (categoria *Utilidade*) para iniciar a conversa após a compra.
- **Chatbot interativo (`GET/POST /webhook/whatsapp`)**:
  - Botão **Meus acessos**: busca compras do número do cliente e reenvia link/login/senha.
  - Botão **Não consigo entrar**: envia guia rápido de acesso.
  - Botão **Falar com suporte**: abre chamado no painel e notifica seu número (`OWNER_WHATSAPP_NUMBER`).
- **Painel Admin (`/admin`)**: cadastre produtos, visualize entregas, reenvie acessos com 1 clique e dispare vendas de teste.

---

## Como subir na sua VPS

1. **Envie a pasta `whatsapp-sales-bot` para a VPS** (ex: `/opt/whatsapp-sales-bot`):
   ```bash
   scp -r whatsapp-sales-bot root@SEU_IP:/opt/whatsapp-sales-bot
   ```
2. **Acesse a VPS e configure o `.env`**:
   ```bash
   cd /opt/whatsapp-sales-bot
   cp .env.example .env
   nano .env
   ```
3. **Instale e inicie** (com Node + PM2):
   ```bash
   bash deploy.sh
   ```
   *(Ou com Docker: `docker compose up -d --build`)*

4. **Configure HTTPS (obrigatório pela Meta)**:
   - Aponte um subdomínio (ex: `bot.seudominio.com.br`) no DNS (registro `A`) para o IP da sua VPS.
   - Use o `Caddyfile` incluído (SSL automático) ou Nginx + Certbot apontando para `127.0.0.1:3000`.

---

## Configuração na Meta (WhatsApp Cloud API)

1. Crie o Template `entrega_acesso_produto` (Idioma: `pt_BR`, Categoria: `Utilidade`) com o texto:
   ```text
   Olá {{1}}! Sua compra de *{{2}}* foi confirmada.

   Seus dados de acesso:
   🔗 Link: {{3}}
   👤 Login: {{4}}
   🔑 Acesso: {{5}}

   Se precisar de ajuda, responda esta mensagem!
   ```
2. No painel **WhatsApp → Configuração → Webhook**:
   - **URL de callback:** `https://bot.seudominio.com.br/webhook/whatsapp`
   - **Token de verificação:** o mesmo valor de `META_VERIFY_TOKEN` no seu `.env`
   - Assine o campo **`messages`**.

## URLs de Webhook para sua Plataforma de Vendas

Envie o segredo `SALES_WEBHOOK_SECRET` no header `X-Webhook-Secret` (ou `?token=SEU_SEGREDO` na URL, ou `hottok` na Hotmart):

- Hotmart: `https://bot.seudominio.com.br/webhook/sales/hotmart`
- Kiwify: `https://bot.seudominio.com.br/webhook/sales/kiwify?token=SEU_SEGREDO`
- Kirvano: `https://bot.seudominio.com.br/webhook/sales/kirvano?token=SEU_SEGREDO`
- Cakto: `https://bot.seudominio.com.br/webhook/sales/cakto?token=SEU_SEGREDO`
- Eduzz: `https://bot.seudominio.com.br/webhook/sales/eduzz?token=SEU_SEGREDO`
- WooCommerce: `https://bot.seudominio.com.br/webhook/sales/woocommerce?token=SEU_SEGREDO`
- Shopify: `https://bot.seudominio.com.br/webhook/sales/shopify?token=SEU_SEGREDO`
- Genérico / Própria: `https://bot.seudominio.com.br/webhook/sales/generic?token=SEU_SEGREDO`
