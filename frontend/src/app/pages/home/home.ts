import { Component, inject } from '@angular/core';
import { CartService } from '../../services/cart.service';

@Component({
  selector: 'app-home',
  styleUrl: './home.css',
  templateUrl: './home.html',
})
export class Home {
  protected readonly cart = inject(CartService);

  protected readonly causePillars = [
    {
      title: '15% de cada venda',
      description:
        'Parte de todo pedido — bolos, caixas de brigadeiro ou fatias — é separada automaticamente para doação.',
    },
    {
      title: 'Ração, vacinas e castração',
      description:
        'Os recursos apoiam abrigos e protetores independentes nos cuidados diários de gatos resgatados.',
    },
    {
      title: 'Prestação de contas',
      description:
        'Compartilhamos mensalmente o resumo das arrecadações e os lares felinos que receberam apoio.',
    },
  ];
}
