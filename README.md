# Candy Cat — Doceria de Gatos

Site artesanal da doceria **Candy Cat**, onde **15% de cada venda** é destinado a abrigos e resgate de gatos.

## Estrutura do projeto

```text
doceria/
├── frontend/               # Aplicação Angular (v22)
│   ├── public/images/      # Imagens e logo da Candy Cat
│   └── src/app/
│       ├── components/     # Botão musical giratório e sacola lateral (tipo iFood)
│       ├── models/         # Interfaces compartilhadas (produtos, sacola, cupons)
│       ├── pages/          # Home, Login (/entrar) e Cadastro (/cadastro)
│       ├── services/       # Auth, CatMusic e Cart/Cupons
│       └── app.routes.ts   # Rotas do frontend
└── backend/                # API REST em Node.js + Express
    └── src/
        ├── data/           # Banco SQLite (node:sqlite), catálogo e migração automática
        ├── middleware/     # Hash de senha (scrypt) e token HMAC
        ├── routes/         # products, coupons, auth, addresses e orders
        ├── utils/          # Gerador de Pix BR Code (CRC16) e QR Code SVG puro
        └── server.js       # Servidor HTTP na porta 3000
```

## Banco de dados (SQLite)

O backend usa o módulo nativo `node:sqlite` (Node 22+) e cria automaticamente o arquivo `backend/data/candycat.db` com tabelas relacionais:
- `users`, `addresses`, `products` (com controle de estoque), `coupons` (públicos e pessoais de uso único), `orders` e `order_items`.
- Na primeira inicialização, dados legados de `backend/data/db.json` são migrados automaticamente.
- Na **primeira compra** de cada cliente (por e-mail ou conta), é gerado automaticamente um cupom exclusivo `VOLTE20-XXXXXX` de **20% OFF** (uso único) para o próximo pedido.
- Pedidos via **Pix** geram código **Pix Copia e Cola** válido (EMV / CRC16-CCITT) com valor exato do pedido já descontado e **QR Code SVG** escaneável.

## Como rodar

### Frontend (Angular)
```bash
cd frontend
npm install
npm start
```
Acesse `http://localhost:4200`.

### Backend (Express)
```bash
cd backend
npm install
npm start
```
A API sobe em `http://localhost:3000` (com fallback local no frontend caso o backend não esteja ligado).

## Rotas principais

### Frontend
- `/` — Landing page, cardápio com botão de adicionar à sacola e causa beneficente
- `/finalizar-pedido` — Checkout em 3 etapas (dados e endereço → pagamento/WhatsApp → confirmação com Pix QR e cupom de recompensa)
- `/meus-pedidos` — Histórico de pedidos, status/QR Pix e cupons de recompensa
- `/entrar` — Tela de login
- `/cadastro` — Tela de cadastro

### Backend
- `GET /api/health` — Status da API e estatísticas do banco SQLite
- `GET /api/products` — Lista de doces (com estoque real)
- `GET /api/products/:id` — Detalhe de um doce
- `GET /api/coupons` — Cupons públicos disponíveis (`MIAU10`, `GATO15`, `CANDY20`)
- `GET /api/coupons/mine` — Cupons pessoais de recompensa (1ª compra) do usuário/e-mail
- `POST /api/coupons/validate` — Validação de cupom (inclui propriedade e uso único) e cálculo de desconto
- `POST /api/auth/register` — Cadastro de usuário
- `POST /api/auth/login` — Login de usuário
- `GET /api/auth/me` — Usuário autenticado (Bearer token) e seus cupons
- `GET /api/addresses`, `POST /api/addresses`, `DELETE /api/addresses/:id` — Endereços salvos do usuário
- `GET /api/orders` — Pedidos registrados
- `GET /api/orders/mine` — Pedidos do usuário autenticado (com Pix QR)
- `GET /api/orders/:id` — Detalhe de pedido (com Pix QR)
- `POST /api/orders` — Criação transacional de pedido (estoque, desconto, Pix BR Code/QR, 15% doação e recompensa de 20% na 1ª compra)
- `PATCH /api/orders/:id/confirm-pix` — Confirmação de pagamento Pix no banco
