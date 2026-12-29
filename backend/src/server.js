import cors from 'cors';
import express from 'express';
import { DB_PATH, getDatabaseStats, getDb } from './data/database.js';
import addressesRoutes from './routes/addresses.routes.js';
import authRoutes from './routes/auth.routes.js';
import couponsRoutes from './routes/coupons.routes.js';
import ordersRoutes from './routes/orders.routes.js';
import productsRoutes from './routes/products.routes.js';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Initialize SQLite database, schema, seeds, and legacy migration
getDb();

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'candy-cat-backend',
    database: 'sqlite',
    stats: getDatabaseStats(),
  });
});

app.use('/api/products', productsRoutes);
app.use('/api/coupons', couponsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/addresses', addressesRoutes);
app.use('/api/orders', ordersRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ message: 'Rota da API não encontrada.' });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: 'Erro interno no servidor.' });
});

app.listen(PORT, () => {
  console.log(`Candy Cat API rodando em http://localhost:${PORT}`);
  console.log(`Banco SQLite ativo em ${DB_PATH}`);
});
