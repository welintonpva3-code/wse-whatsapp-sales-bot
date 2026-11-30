import crypto from 'node:crypto';

export class WhatsAppClient {
  constructor(config, fetchImpl = globalThis.fetch, storage = null) {
    this.config = config;
    this.fetch = fetchImpl;
    this.storage = storage;
  }

  get baseUrl() {
    const { graphVersion, phoneNumberId } = this.config.meta;
    return `https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`;
  }

  verifySignature(rawBody, signatureHeader) {
    const secret = this.config.meta.appSecret;
    if (!secret) return true; // Se não configurado, ignora validação
    if (!signatureHeader || !rawBody) return false;
    const expected =
      'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(String(signatureHeader), 'utf8');
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  async _sendPayload(payload) {
    if (this.config.dryRun) {
      console.log('[DRY_RUN] WhatsApp payload:', JSON.stringify(payload));
      return {
        dryRun: true,
        messages: [{ id: `wamid.dryrun.${Date.now()}` }],
      };
    }

    const { phoneNumberId, accessToken } = this.config.meta;
    if (!phoneNumberId || !accessToken) {
      throw new Error(
        'META_PHONE_NUMBER_ID e META_ACCESS_TOKEN precisam estar configurados no .env'
      );
    }

    const res = await this.fetch(this.baseUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `HTTP ${res.status}`;
      const errCode = data?.error?.code ? ` (code ${data.error.code})` : '';
      throw new Error(`Meta Cloud API error: ${errMsg}${errCode}`);
    }
    return data;
  }

  /**
   * Envia template aprovado pela Meta (obrigatório para iniciar conversa após uma compra).
   * Variáveis do corpo: {{1}} = nome, {{2}} = produto, {{3}} = link de acesso
   */
  async sendAccessTemplate(toPhone, { customerName, productName, accessUrl }) {
    const { templateName, templateLang } = this.config.meta;
    const safeParam = (val, fallback = '-') => {
      const cleaned = String(val || fallback)
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{4,}/g, '   ')
        .trim();
      return cleaned || fallback;
    };

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone,
      type: 'template',
      template: {
        name: templateName,
        language: { code: templateLang },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: safeParam(customerName, 'Cliente') },
              { type: 'text', text: safeParam(productName, 'Seu Produto') },
              { type: 'text', text: safeParam(accessUrl, 'Confira seu e-mail') },
            ],
          },
        ],
      },
    };

    const resData = await this._sendPayload(payload);
    if (this.storage) {
      this.storage.appendMessage({
        phone: toPhone,
        contactName: customerName,
        direction: 'out',
        type: 'template',
        text: `[Template ${templateName}] Produto: ${safeParam(productName, 'Produto')} | Link: ${safeParam(accessUrl, '-')}`,
        metaMessageId: resData?.messages?.[0]?.id || '',
      });
    }
    return resData;
  }

  async sendText(toPhone, bodyText, previewUrl = true) {
    const resData = await this._sendPayload({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone,
      type: 'text',
      text: {
        preview_url: previewUrl,
        body: String(bodyText).slice(0, 4096),
      },
    });
    if (this.storage) {
      this.storage.appendMessage({
        phone: toPhone,
        direction: 'out',
        type: 'text',
        text: String(bodyText).slice(0, 4096),
        metaMessageId: resData?.messages?.[0]?.id || '',
      });
    }
    return resData;
  }

  /**
   * Envia mensagem com até 3 botões de resposta rápida (dentro da janela de 24h).
   */
  async sendButtons(toPhone, bodyText, buttons, footerText = '') {
    const interactive = {
      type: 'button',
      body: { text: String(bodyText).slice(0, 1024) },
      action: {
        buttons: buttons.slice(0, 3).map((b) => ({
          type: 'reply',
          reply: {
            id: String(b.id).slice(0, 256),
            title: String(b.title).slice(0, 20),
          },
        })),
      },
    };
    if (footerText) {
      interactive.footer = { text: String(footerText).slice(0, 60) };
    }

    return this._sendPayload({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone,
      type: 'interactive',
      interactive,
    });
  }

  async markAsRead(messageId) {
    if (!messageId || this.config.dryRun) return;
    try {
      await this._sendPayload({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: messageId,
      });
    } catch {
      // Não interrompe o fluxo se markAsRead falhar
    }
  }
}
