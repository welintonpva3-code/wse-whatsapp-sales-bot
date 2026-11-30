# Documentação Técnica & As-Built — WSE Sistemas (WhatsApp Sales Bot)

**Versão:** 1.0.0 | **Data:** 30/11/2026 | **Ambiente:** Produção (Proxmox CT 104)

---

## 1. Arquitetura Lógica e Fluxo de Dados

```text
[Plataforma de Vendas (Kavoo / Hotmart / etc.)]
        │  POST /webhook/sales/:provider?token=...
        ▼
[Host Proxmox 131.161.37.50 — Caddy HTTPS (:443)]
        │  reverse_proxy http://192.168.48.20:3000
        ▼
[CT 104 (dc-proxmox) — Node.js v20 (:3000)]
        ├──► Valida segredo + Idempotência (data/orders.json)
        ├──► Resolve link de acesso (Produto cadastrado > links.member)
        ├──► Dispara Template Oficial via Meta Graph API v21.0
        └──► Recebe respostas do cliente (POST /webhook/whatsapp)
                └──► Chatbot (Meus acessos / Ajuda / Suporte + Alerta)
```

---

## 2. Inventário e Configuração Atual (*As-Built*)

| Item | Valor em Produção |
| :--- | :--- |
| **Host Proxmox** | `131.161.37.50` (Debian 13 / `lab`) |
| **Container LXC** | `104` (`dc-proxmox`, Debian 12, IP `192.168.48.20/22`) |
| **Diretório da Aplicação** | `/opt/whatsapp-sales-bot` |
| **Serviço systemd** | `whatsapp-sales-bot.service` (porta interna `3000`) |
| **Domínio Público (HTTPS)** | `https://boot.wsesistemas.com.br` (Caddy `/etc/caddy/Caddyfile`) |
| **Painel Admin / PWA** | `https://boot.wsesistemas.com.br/admin` |
| **Manual do Cliente** | `https://boot.wsesistemas.com.br/manual` |
| **Persistência de Dados** | `/opt/whatsapp-sales-bot/data/` (`products.json`, `orders.json`, `messages.json`, `support_tickets.json`) |
| **Número Meta Oficial** | `+55 66 9229-6458` (`META_PHONE_NUMBER_ID=1182546511602732`) |
| **Template Ativo** | `entrega_acesso_produto` (`pt_BR`, Utilidade, 3 variáveis) |

---

## 3. Endpoints da API

- `GET /health` — Healthcheck do serviço (`ok`, `dryRun`, `metaConfigured`).
- `GET /webhook/whatsapp` — Verificação de token da Meta (`hub.verify_token`).
- `POST /webhook/whatsapp` — Recebe mensagens/botões do WhatsApp (validado via `X-Hub-Signature-256`).
- `POST /webhook/sales/:provider` — Recebe vendas aprovadas (`kavoo`, `hotmart`, `kiwify`, `kirvano`, `cakto`, `eduzz`, `woocommerce`, `shopify`, `generic`).
- `GET /admin`, `GET /manifest.json`, `GET /sw.js`, `GET /manual` — Interface web, PWA e manual do cliente.
- `POST /api/admin/login`, `GET /api/admin/overview`, `POST /api/admin/settings`, `POST /api/admin/products`, `GET/POST /api/admin/chats/*`.

---

## 4. Procedimento Operacional Padrão (POP / Runbook)

### Verificar status e logs na CT 104
```bash
pct exec 104 -- systemctl status whatsapp-sales-bot
pct exec 104 -- journalctl -u whatsapp-sales-bot -n 50 --no-pager
```

### Reiniciar o serviço após alteração no `.env`
```bash
pct exec 104 -- systemctl restart whatsapp-sales-bot
curl -s https://boot.wsesistemas.com.br/health
```

### Backup dos dados
```bash
pct exec 104 -- tar -czf /root/backup-bot-$(date +%F).tar.gz /opt/whatsapp-sales-bot/data /opt/whatsapp-sales-bot/.env
```

### Solução de Falhas Comuns
- **`Authentication Error (code 190)`**: Token da Meta expirado/inválido. Gerar novo Token Permanente no Business Manager (*Usuários do sistema*) e atualizar em **Configurações → Integração Meta** (ou `.env`).
- **Cliente recebeu link que expira (`auto-login`)**: Cadastrar o ID do produto (ex: `2273`) na aba **Produtos** com o link fixo `https://members.kavoo.com.br`.
- **Venda não aparece em Pedidos**: Verificar na plataforma de vendas se o webhook aponta para `/webhook/sales/kavoo?token=...` e se o evento `SALE_APPROVED` está ativo.

---

## 5. Documentação de Uso (Operação Diária)

1. **Acompanhar atendimentos:** Acesse `https://boot.wsesistemas.com.br/admin` → **Chat ao Vivo** ou **Suporte** (clique em qualquer chamado para abrir o chat do cliente).
2. **Instalar no celular (PWA):** Clique em **📲 Instalar App** e **🔔 Ativar Notificações** no topo do painel.
3. **Adicionar novas plataformas:** Em **Configurações → Webhooks & Plataformas**, selecione ou adicione o nome da plataforma e copie a URL gerada.
