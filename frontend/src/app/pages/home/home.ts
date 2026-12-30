import { Component, computed, inject } from '@angular/core';
import { CartService } from '../../services/cart.service';

interface MenuCategoryDefinition {
  id: string;
  title: string;
  description: string;
}

const MENU_CATEGORIES: MenuCategoryDefinition[] = [
  {
    id: 'brownies',
    title: 'Brownies',
    description: 'Massa intensa de chocolate com casquinha crocante e centro macio.',
  },
  {
    id: 'bolos-de-pote',
    title: 'Bolo de pote',
    description: 'Camadas fofinhas e recheio cremoso servidas em potinhos individuais.',
  },
  {
    id: 'docinhos',
    title: 'Docinhos',
    description: 'Caixinhas de brigadeiros gourmet feitos à mão, em sabores clássicos.',
  },
  {
    id: 'palha-italiana',
    title: 'Palha italiana',
    description: 'Quadradinhos crocantes e cremosos para dividir (ou não!).',
  },
  {
    id: 'trufas',
    title: 'Trufas',
    description: 'Trufas artesanais com recheio cremoso em cada mordida.',
  },
];

@Component({
  selector: 'app-home',
  styleUrl: './home.css',
  templateUrl: './home.html',
})
export class Home {
  protected readonly cart = inject(CartService);

  protected readonly menuGroups = computed(() => {
    const products = this.cart.products();
    const knownCategories = new Set(MENU_CATEGORIES.map((category) => category.id));
    const groups = MENU_CATEGORIES.map((category) => ({
      ...category,
      items: products.filter((product) => product.category === category.id),
    })).filter((group) => group.items.length > 0);

    const otherProducts = products.filter((product) => !knownCategories.has(product.category));
    if (otherProducts.length > 0) {
      groups.push({
        id: 'outros',
        title: 'Outros doces',
        description: 'Mais delícias artesanais da Candy Cat.',
        items: otherProducts,
      });
    }
    return groups;
  });

  protected readonly causePillars = [
    {
      title: '15% de cada venda',
      description:
        'Parte de todo pedido — brownies, bolos de pote, docinhos ou trufas — é separada automaticamente para doação.',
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
