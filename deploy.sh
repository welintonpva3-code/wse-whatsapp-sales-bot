#!/usr/bin/env bash
set -euo pipefail

# Script de instalação rápida em VPS Ubuntu/Debian (executar dentro da pasta do projeto na VPS)
echo "==> Instalando Node.js 20 e PM2 (se necessário)..."
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

echo "==> Instalando dependências do projeto..."
npm ci --omit=dev

if [ ! -f .env ]; then
  cp .env.example .env
  echo "ATENÇÃO: Arquivo .env criado a partir de .env.example. Edite suas credenciais da Meta antes de ir para produção!"
fi

echo "==> Iniciando aplicação com PM2..."
pm2 start src/server.js --name whatsapp-sales-bot --update-env || pm2 restart whatsapp-sales-bot --update-env
pm2 save
pm2 startup || true

echo ""
echo "✅ Sistema rodando na porta 3000!"
echo "Teste local: curl http://127.0.0.1:3000/health"
echo "Painel Admin: http://SEU-IP:3000/admin"
echo ""
echo "IMPORTANTE: A Meta exige HTTPS com domínio válido (ex: https://bot.seudominio.com.br/webhook/whatsapp)."
echo "Use Nginx + Certbot ou Caddy para apontar seu domínio para 127.0.0.1:3000."
