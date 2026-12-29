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
        ├── data/           # Catálogo, cupons e persistência JSON local
        ├── middleware/     # Hash de senha (scrypt) e token HMAC
        ├── routes/         # products, coupons, auth e orders
        └── server.js       # Servidor HTTP na porta 3000
```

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
- `/entrar` — Tela de login
- `/cadastro` — Tela de cadastro

### Backend
- `GET /api/health` — Status da API
- `GET /api/products` — Lista de doces
- `GET /api/products/:id` — Detalhe de um doce
- `GET /api/coupons` — Cupons disponíveis (`MIAU10`, `GATO15`, `CANDY20`)
- `POST /api/coupons/validate` — Validação de cupom e cálculo de desconto
- `POST /api/auth/register` — Cadastro de usuário
- `POST /api/auth/login` — Login de usuário
- `GET /api/auth/me` — Usuário autenticado (Bearer token)
- `GET /api/orders` — Pedidos registrados
- `POST /api/orders` — Criação de pedido com cálculo de desconto e 15% de doação
