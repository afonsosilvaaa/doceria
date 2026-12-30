import { Routes } from '@angular/router';
import { Admin } from './pages/admin/admin';
import { Checkout } from './pages/checkout/checkout';
import { Home } from './pages/home/home';
import { Login } from './pages/login/login';
import { Orders } from './pages/orders/orders';
import { Register } from './pages/register/register';

export const routes: Routes = [
  { path: '', component: Home, title: 'Candy Cat — Doceria de Gatos' },
  { path: 'finalizar-pedido', component: Checkout, title: 'Finalizar pedido — Candy Cat' },
  { path: 'meus-pedidos', component: Orders, title: 'Meus pedidos — Candy Cat' },
  { path: 'entrar', component: Login, title: 'Entrar — Candy Cat' },
  { path: 'cadastro', component: Register, title: 'Criar conta — Candy Cat' },
  { path: 'admin', component: Admin, title: 'Painel da loja — Candy Cat' },
  { path: '**', redirectTo: '' },
];
