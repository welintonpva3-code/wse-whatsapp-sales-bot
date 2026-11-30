# Contexto do Projeto — WSE Sistemas (WhatsApp Sales Bot)

Este arquivo resume tudo o que foi construído, configurado e implantado para que qualquer outra IA ou desenvolvedor possa dar continuidade imediatamente.

## 1. Visão Geral
Sistema em **Node.js (Express, ESM)** para:
- Receber webhooks de plataformas de vendas (**Kavoo**, Hotmart, Kiwify, Kirvano, Cakto, Eduzz, WooCommerce, Shopify e Generic).
- Enviar os dados de acesso do produto comprado via **API Oficial do WhatsApp (Meta Cloud API)** usando Template aprovado.
- Operar um **Chatbot interativo** com botões (*Meus acessos*, *Não consigo entrar*, *Falar com suporte*).
- Disponibilizar um **Painel Web + PWA** (`/admin`) com Dashboard, Chat ao Vivo, Produtos, Simular Venda, Pedidos, Suporte clicável, Configurações/Integrações e Notificações.
- Disponibilizar um **Manual Visual do Cliente** (`/manual`).

## 2. Infraestrutura em Produção (Proxmox)
- **Host Proxmox:** `131.161.37.50` (`lab`, Debian 13)
- **Container LXC:** `104` (`dc-proxmox`, Debian 12, IP `192.168.48.20/22`)
- **Diretório na CT 104:** `/opt/whatsapp-sales-bot`
- **Serviço systemd:** `whatsapp-sales-bot.service` (porta `3000`)
- **Proxy HTTPS (Caddy no host):** `https://boot.wsesistemas.com.br` → `http://192.168.48.20:3000`

## 3. Integrações Configuradas
- **Meta Cloud API:**
  - `META_PHONE_NUMBER_ID`: `1182546511602732` (`+55 66 9229-6458`)
  - `META_TEMPLATE_NAME`: `entrega_acesso_produto` (`pt_BR`, Utilidade, 3 variáveis: `{{1}}` Nome, `{{2}}` Produto, `{{3}}` Link)
  - Webhook Meta: `https://boot.wsesistemas.com.br/webhook/whatsapp`
- **Kavoo:**
  - Parser nativo em `src/salesParsers.js` (`customer`, `product.product_id`, `transaction.code`, `status.code === "SALE_APPROVED"`, `links.member`).
  - Prioridade de link em `src/access.js`: `product?.accessUrl || order.accessUrl` (para evitar que o link único `auto-login` da Kavoo expire quando o produto estiver cadastrado).

## 4. Arquivos Principais
- `src/server.js` — Servidor Express, webhooks, APIs `/api/admin/*`, PWA e `/manual`
- `src/whatsapp.js` — Cliente Meta Cloud API + log de mensagens enviadas
- `src/chatbot.js` — Motor do chatbot + log de mensagens recebidas + alerta de suporte
- `src/salesParsers.js` — Parsers multi-plataforma (incluindo Kavoo)
- `src/fulfillment.js` — Entrega com idempotência
- `src/access.js` — Resolução de link de acesso e placeholders
- `src/storage.js` — Persistência em `data/*.json`
- `public/admin.html`, `public/manifest.json`, `public/sw.js` — Painel Web + PWA
- `public/manual-cliente.html` — Manual visual do cliente (`/manual`)
- `DOCUMENTACAO_TECNICA.md` e `DOCUMENTACAO_WEB.md` — Documentação técnica e do painel web
- `tests/bot.test.js` — Testes automatizados (`npm test`, 4/4 passando)
