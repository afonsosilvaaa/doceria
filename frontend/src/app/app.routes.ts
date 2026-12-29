import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';

export const routes: Routes = [
  { path: '', component: Home, title: 'Candy Cat — Doceria de Gatos' },
  { path: 'entrar', component: Login, title: 'Entrar — Candy Cat' },
  { path: 'cadastro', component: Register, title: 'Criar conta — Candy Cat' },
  { path: '**', redirectTo: '' },
];
