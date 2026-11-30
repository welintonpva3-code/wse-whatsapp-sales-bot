# Documentação do Painel Web — WSE Sistemas

**URL de acesso:** `https://boot.wsesistemas.com.br/admin`  
**Login padrão:** Usuário `admin` | Senha `admin123` *(ou `ADMIN_TOKEN`)*

---

## 1. Barra Superior (Status e App)

- **Selos de Status:**
  - `Meta API: Configurada` (verde) — credenciais da Meta ativas.
  - `Produção` (verde) — envios reais habilitados (`DRY_RUN=false`).
  - `Envio: template` — primeiro disparo após compra usa modelo aprovado pela Meta.
- **📲 Instalar App:** instala o painel como aplicativo (PWA) no computador ou celular.
- **🔔 Ativar Notificações:** liga/desliga alertas sonoros e pop-ups quando um cliente abre chamado de suporte.

---

## 2. Abas do Menu Lateral

| Aba | Para que serve | Como usar |
| :--- | :--- | :--- |
| **📊 Dashboard** | Visão geral em tempo real. | Mostra totais de pedidos, acessos enviados, conversas ativas, chamados e produtos + atalhos rápidos. |
| **💬 Chat ao Vivo** | Atendimento humano via WhatsApp. | Selecione uma conversa à esquerda (ou digite um número com `55` + DDD e clique em **Abrir**) e envie mensagens pelo campo inferior. |
| **📦 Produtos** | Cadastro dos links fixos de acesso. | Preencha **ID do Produto** (igual ao da plataforma de vendas), Nome, Link de Acesso (ex: `https://members.kavoo.com.br`) e salve. Use **✏️ Editar** para atualizar ou **Remover** para excluir. |
| **🧪 Simular Venda** | Teste de disparo real. | Informe um número de WhatsApp (`55` + DDD) e clique em **Disparar Venda de Teste** para validar o envio do template. |
| **🧾 Pedidos & Entregas** | Histórico de vendas recebidas. | Mostra status (`sent`, `failed`, `missing_phone`) e permite clicar em **Reenviar** com 1 clique. |
| **🛟 Suporte** | Chamados abertos pelo chatbot. | Clique em qualquer linha (ou em **💬 Abrir Chat**) para ir direto à conversa do cliente no Chat ao Vivo. |
| **⚙️ Configurações** | Ajustes gerais, Meta e Webhooks. | Dividida em 3 submenus (detalhados abaixo). |

---

## 3. Submenus de ⚙️ Configurações

### 👤 Geral & Acesso
- **Nome da Loja:** exibido nas mensagens automáticas do chatbot.
- **WhatsApp do Responsável:** número (`55` + DDD) que recebe alerta no WhatsApp quando um cliente pede suporte.
- **Usuário / Nova Senha do Painel:** altera o login de acesso ao painel web.

### 💬 Integração Meta
- **Webhook Meta:** URL (`https://boot.wsesistemas.com.br/webhook/whatsapp`) com botão **Copiar** para colar no Meta for Developers.
- **Meta Phone Number ID / Template Name / Access Token:** permite atualizar o número remetente, nome do template e token permanente direto pela web.

### 🔗 Webhooks & Plataformas de Vendas
- **Segredo dos Webhooks:** token de segurança (`?token=...`) exigido nas URLs de venda.
- **Gerador de URL + Lista Completa:** escolha qualquer plataforma (*Kavoo, Hotmart, Kiwify, Kirvano, Cakto, Eduzz, WooCommerce, Shopify, Generic*) e clique em **Copiar**.
- **+ Adicionar Nova Plataforma:** digite o nome de uma nova plataforma (ex: `braip`) e clique em **Adicionar** para gerar a URL dela na hora. Todas funcionam simultaneamente.
