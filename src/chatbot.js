import { formatAccessTextMessage, resolveProductAccess } from './access.js';
import { normalizePhone } from './phone.js';

function extractIncomingText(message) {
  if (!message) return { text: '', buttonId: '' };
  if (message.type === 'text') {
    return { text: message.text?.body || '', buttonId: '' };
  }
  if (message.type === 'interactive') {
    const reply = message.interactive?.button_reply || message.interactive?.list_reply;
    return { text: reply?.title || '', buttonId: reply?.id || '' };
  }
  if (message.type === 'button') {
    return { text: message.button?.text || '', buttonId: message.button?.payload || '' };
  }
  return { text: '', buttonId: '' };
}

export class ChatbotEngine {
  constructor({ config, storage, whatsapp }) {
    this.config = config;
    this.storage = storage;
    this.whatsapp = whatsapp;
  }

  async sendMainMenu(toPhone, customerName) {
    const greeting = customerName ? `Olá, *${customerName}*!` : 'Olá!';
    const body = `${greeting} Sou o assistente virtual da *${this.config.storeName}*.\n\nComo posso te ajudar agora?`;
    return this.whatsapp.sendButtons(
      toPhone,
      body,
      [
        { id: 'btn_meus_acessos', title: 'Meus acessos' },
        { id: 'btn_ajuda_acesso', title: 'Não consigo entrar' },
        { id: 'btn_suporte', title: 'Falar com suporte' },
      ],
      `Atendimento: ${this.config.supportHours}`
    );
  }

  async sendCustomerOrders(toPhone, customerName) {
    const orders = this.storage.findOrdersByPhone(toPhone);
    if (!orders.length) {
      await this.whatsapp.sendButtons(
        toPhone,
        'Não encontrei nenhuma compra vinculada a este número de WhatsApp.\n\nSe você comprou usando outro telefone, clique em *Falar com suporte* e informe o e-mail da compra.',
        [
          { id: 'btn_suporte', title: 'Falar com suporte' },
          { id: 'btn_menu', title: 'Voltar ao menu' },
        ]
      );
      return;
    }

    const latestOrders = orders.slice(0, 3);
    for (const order of latestOrders) {
      const access = resolveProductAccess(order, this.storage);
      const msg = formatAccessTextMessage(order, access, this.config.storeName);
      await this.whatsapp.sendText(toPhone, msg, true);
    }

    await this.whatsapp.sendButtons(
      toPhone,
      `Prontinho${customerName ? `, ${customerName}` : ''}! Acima estão seus dados de acesso. Conseguiu entrar?`,
      [
        { id: 'btn_ajuda_acesso', title: 'Não consigo entrar' },
        { id: 'btn_suporte', title: 'Falar com suporte' },
      ]
    );
  }

  async sendAccessHelp(toPhone) {
    const text = [
      '🛠️ *Dicas rápidas para acessar seu produto:*',
      '',
      '1️⃣ Verifique se digitou exatamente o *mesmo e-mail* usado na compra.',
      '2️⃣ Se for o primeiro acesso, clique em *"Esqueci minha senha"* ou *"Primeiro acesso"* na página de login.',
      '3️⃣ Confira também a caixa de *Spam / Promoções* do seu e-mail.',
      '',
      'Se ainda não conseguir entrar, clique abaixo para falar com nossa equipe.',
    ].join('\n');

    await this.whatsapp.sendButtons(toPhone, text, [
      { id: 'btn_meus_acessos', title: 'Reenviar acesso' },
      { id: 'btn_suporte', title: 'Falar com suporte' },
    ]);
  }

  async handleSupportRequest(toPhone, customerName, userMessage) {
    const ticket = this.storage.createTicket({
      customerPhone: toPhone,
      customerName,
      message: userMessage || 'Cliente solicitou atendimento humano',
    });

    await this.whatsapp.sendText(
      toPhone,
      `✅ Chamado *${ticket.id}* registrado!\n\nNossa equipe já foi avisada e vai te responder aqui mesmo pelo WhatsApp.\nHorário de atendimento: *${this.config.supportHours}*.\n\nSe puder, já deixe escrito seu *e-mail de compra* e a sua dúvida.`
    );

    const ownerPhone = normalizePhone(this.config.ownerWhatsappNumber);
    if (ownerPhone && ownerPhone !== toPhone) {
      try {
        await this.whatsapp.sendText(
          ownerPhone,
          `🔔 *Novo pedido de suporte (${ticket.id})*\nCliente: ${customerName || 'Sem nome'}\nWhatsApp: +${toPhone}\nMensagem: ${ticket.message}`
        );
      } catch (err) {
        console.error('Falha ao notificar OWNER_WHATSAPP_NUMBER:', err.message);
      }
    }
  }

  /**
   * Processa o payload recebido do webhook oficial da Meta (POST /webhook/whatsapp).
   */
  async handleWebhookPayload(payload) {
    const entries = payload?.entry || [];
    const results = [];

    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const value = change?.value || {};
        const contacts = value.contacts || [];
        const messages = value.messages || [];

        for (const msg of messages) {
          const fromPhone = normalizePhone(msg.from);
          if (!fromPhone) continue;

          const contactProfile = contacts.find((c) => normalizePhone(c.wa_id) === fromPhone);
          const customerName = contactProfile?.profile?.name || '';
          const { text, buttonId } = extractIncomingText(msg);
          const normalized = `${buttonId} ${text}`.toLowerCase().trim();

          this.storage.appendMessage({
            phone: fromPhone,
            contactName: customerName,
            direction: 'in',
            type: msg.type || 'text',
            text: text || `[${msg.type || 'mensagem'}]`,
            metaMessageId: msg.id || '',
          });

          await this.whatsapp.markAsRead(msg.id);

          if (
            buttonId === 'btn_meus_acessos' ||
            /\b(acesso|acessos|reenviar|link|login|senha|produto|curso|1)\b/.test(normalized)
          ) {
            await this.sendCustomerOrders(fromPhone, customerName);
            results.push({ fromPhone, action: 'send_access' });
          } else if (
            buttonId === 'btn_ajuda_acesso' ||
            /\b(nao consigo|não consigo|erro|ajuda|duvida|dúvida|problema|2)\b/.test(normalized)
          ) {
            await this.sendAccessHelp(fromPhone);
            results.push({ fromPhone, action: 'send_help' });
          } else if (
            buttonId === 'btn_suporte' ||
            /\b(suporte|atendente|humano|falar com|3)\b/.test(normalized)
          ) {
            await this.handleSupportRequest(fromPhone, customerName, text);
            results.push({ fromPhone, action: 'open_support_ticket' });
          } else {
            await this.sendMainMenu(fromPhone, customerName);
            results.push({ fromPhone, action: 'send_menu' });
          }
        }
      }
    }

    return results;
  }
}
