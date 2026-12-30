import cors from 'cors';
import express from 'express';
import { getDatabaseStats, getDb } from './data/database.js';
import addressesRoutes from './routes/addresses.routes.js';
import authRoutes from './routes/auth.routes.js';
import couponsRoutes from './routes/coupons.routes.js';
import ordersRoutes from './routes/orders.routes.js';
import productsRoutes from './routes/products.routes.js';
import shippingRoutes from './routes/shipping.routes.js';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json());

app.get('/api/health', async (_req, res, next) => {
  try {
    res.json({
      status: 'ok',
      service: 'candy-cat-backend',
      database: 'turso',
      stats: await getDatabaseStats(),
    });
  } catch (err) {
    next(err);
  }
});

app.use('/api/products', productsRoutes);
app.use('/api/coupons', couponsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/addresses', addressesRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/shipping', shippingRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ message: 'Rota da API não encontrada.' });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: 'Erro interno no servidor.' });
});

async function start() {
  // Initialize Turso database, schema, seeds, and legacy migration
  await getDb();

  app.listen(PORT, () => {
    console.log(`Candy Cat API rodando em http://localhost:${PORT}`);
    console.log('Banco Turso conectado via TURSO_DATABASE_URL');
  });
}

start().catch((err) => {
  console.error('Falha ao iniciar o servidor:', err);
  process.exit(1);
});
