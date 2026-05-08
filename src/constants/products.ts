export interface Product {
  id: string;
  name: string;
  credits: number;
  regens: number;
  price: number; // UAH
}

export const PRODUCTS: Product[] = [
  {
    id: 'starter',
    name: 'Стартовий',
    credits: 10,
    regens: 2,
    price: 99,
  },
  {
    id: 'standard',
    name: 'Основний',
    credits: 40,
    regens: 8,
    price: 199,
  },
  {
    id: 'pro',
    name: 'Про',
    credits: 100,
    regens: 20,
    price: 499,
  },
];
