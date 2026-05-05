export interface Product {
  id: string;
  name: string;
  credits: number;
  regens: number;
  packages: number; // кількість пакетів для /add_credits
  price: number;    // UAH
}

export const PRODUCTS: Product[] = [
  {
    id: 'starter',
    name: 'Стартер',
    credits: 60,
    regens: 10,
    packages: 1,
    price: 150,
  },
  {
    id: 'standard',
    name: 'Стандарт',
    credits: 180,
    regens: 30,
    packages: 3,
    price: 400,
  },
  {
    id: 'pro',
    name: 'Про',
    credits: 360,
    regens: 60,
    packages: 6,
    price: 750,
  },
];
