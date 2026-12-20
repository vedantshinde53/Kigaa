import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);

export const GLOBAL_ICECREAM_NOTE =
  'Any Single or Double Scoop Contains 100 ml of Ice Cream. We proudly serve ice cream, not frozen desserts.';

export const MENU_SEED_DATA = [
  {
    name: 'OPEN TOAST',
    note: '',
    items: [
      { name: 'Cheese Chilli Toast', price: 110 },
      { name: 'Stuffed Garlic Bread', price: 120 },
      { name: 'Paneer Toast', price: 120 },
    ],
  },
  {
    name: 'FAMILY PACK ICE CREAM (500 ML)',
    note: GLOBAL_ICECREAM_NOTE,
    items: [
      { name: 'Butterscotch', price: 280 },
      { name: 'American Nuts', price: 280 },
      { name: 'Mango', price: 280 },
      { name: 'Muskmelon', price: 280 },
      { name: 'Guava (Peru)', price: 280 },
      { name: 'Belgian Chocolate', price: 280 },
      { name: 'Anjeer Badam', price: 280 },
      { name: 'Shahi Gulkand', price: 280 },
      { name: 'Red Velvet', price: 280 },
      { name: 'Chocolate Brownie Fudge', price: 290 },
      { name: 'Mix Berries', price: 300 },
      { name: 'Lotus Biscoff', price: 320 },
      { name: 'No Added Sugar Anjeer', price: 280 },
    ],
  },
  {
    name: 'HOT BEVERAGES',
    note: '',
    items: [
      { name: 'Hot Coffee', price: 50 },
      { name: 'Hot Chocolate', price: 100 },
      { name: 'Black Coffee', price: 50 },
    ],
  },
  {
    name: 'PIZZA (8" SIZE)',
    note: 'We do not use analogue Paneer',
    items: [
      { name: 'Margherita', price: 150, description: 'Classic sauce & mozzarella' },
      { name: 'Corn Cheese', price: 160, description: 'Classic sauce, corn & mozzarella' },
      { name: 'Veg Sunshine', price: 170, description: 'Corn, capsicum, bell pepper & mozzarella' },
      { name: 'Spicy Magic', price: 180, description: 'Spiced onion & capsicum, mozzarella' },
      { name: 'Paneer Makhani', price: 190, description: 'Paneer, bell pepper, capsicum & mozzarella' },
      { name: 'Royal Veg', price: 210, description: 'Paneer, bell pepper, capsicum, corn & mozzarella' },
    ],
  },
  {
    name: 'SANDWICH',
    note: 'We do not use cheese analogue',
    items: [
      { name: 'Veg Cheese Grilled', price: 80 },
      { name: 'Veg Cheese Club', price: 90 },
      { name: 'Choco Burst', price: 100 },
      { name: 'Veg Cheese Club Grilled', price: 110 },
      { name: 'Corn Cheese Grilled', price: 110 },
      { name: 'Bombay Masala', price: 140 },
      { name: 'Paneer Tikka', price: 140 },
      { name: 'Extra Cheese', price: 30, isAddon: 1 },
      { name: 'Extra Dip', price: 10, isAddon: 1 },
    ],
  },
  {
    name: 'BURGER',
    note: '',
    items: [
      { name: 'Veg Cheese Burger', price: 100 },
      { name: 'Garlic Chilli Burger', price: 120 },
      { name: 'Tandoori Mayo Burger', price: 130 },
    ],
  },
  {
    name: 'CRUNCHY FRIES',
    note: '',
    items: [
      { name: 'Classic Salty Fries', price: 70 },
      { name: 'Peri - Peri Fries', price: 80 },
      { name: 'Veg Nuggets', price: 70 },
      { name: 'Veg Cheese Cutlet', price: 80 },
      { name: 'Cheesy Nachos', price: 100 },
      { name: 'Cheesy Burst Fries', price: 120 },
    ],
  },
  {
    name: 'MILKSHAKE',
    note: '',
    items: [
      { name: 'Mango', price: 80 },
      { name: 'Strawberry', price: 80 },
      { name: 'Anjeer', price: 100 },
      { name: 'Gulkand', price: 80 },
      { name: 'Chocolate', price: 80 },
      { name: 'Dryfruit Mawa', price: 100 },
      { name: 'Kesar Pista', price: 100 },
    ],
  },
  {
    name: 'THICK SHAKE',
    note: '',
    items: [
      { name: 'Brownie', price: 110 },
      { name: 'Kitkat', price: 110 },
      { name: 'Oreo', price: 110 },
    ],
  },
  {
    name: 'FALOODA',
    note: '',
    items: [
      { name: 'Rose-cashew Falooda', price: 120 },
      { name: 'Royal Falooda', price: 130 },
      { name: 'Keshar Pista Falooda', price: 120 },
    ],
  },
  {
    name: 'MASTANI',
    note: '',
    items: [
      { name: 'Mango', price: 100 },
      { name: 'Strawberry', price: 100 },
      { name: 'Anjeer', price: 130 },
      { name: 'Gulkand', price: 100 },
      { name: 'Chocolate', price: 110 },
      { name: 'Dryfruit Mawa', price: 130 },
      { name: 'Kesar Pista', price: 110 },
      { name: 'Fusion Mastani', price: 130 },
    ],
  },
  {
    name: 'KIGA SUNDAE',
    note: GLOBAL_ICECREAM_NOTE,
    items: [
      { name: 'Mudslide Monster', price: 170 },
      { name: 'Rainbow Sundae', price: 190 },
    ],
  },
  {
    name: 'KULFI',
    note: '',
    items: [
      { name: 'Malai', price: 60 },
      { name: 'Gulkand', price: 60 },
      { name: 'Pista', price: 60 },
    ],
  },
  {
    name: 'ALL ICE CREAM',
    note: GLOBAL_ICECREAM_NOTE,
    items: [
      { name: 'Honey Nut Crunch', price: 80 },
      { name: 'Keshar Pista', price: 80 },
      { name: 'American Nuts', price: 80 },
      { name: 'Butter Scotch', price: 80 },
      { name: 'Mawa Rabdi', price: 80 },
      { name: 'Belgian Chocolate Choco Chips', price: 80 },
      { name: 'Mississippi Mud', price: 80 },
      { name: 'Chocolate Brownie Fudge', price: 80 },
      { name: 'Caramel Chocolate', price: 80 },
      { name: 'Mango', price: 80 },
      { name: 'Shahi Gulkand', price: 80 },
      { name: 'Lychee Cherry', price: 80 },
      { name: 'Guava (Peru)', price: 80 },
      { name: 'Muskmelon', price: 80 },
      { name: 'Strawberry', price: 80 },
      { name: 'Anjir Badam', price: 80 },
      { name: 'Pineapple Cranberry', price: 80 },
      { name: 'Mix Berries', price: 80 },
      { name: 'Red Velvet', price: 80 },
      { name: 'Cotton Candy', price: 80 },
      { name: 'Vanilla', price: 80 },
      { name: 'Lotus Biscoff', price: 80 },
      { name: 'Dates Caramel', price: 80 },
      { name: 'Coconut Cream', price: 80 },
      { name: 'Fruit Blast', price: 80 },
      { name: 'Black Current', price: 80 },
    ],
  },
  {
    name: 'NO ADDED SUGAR ICE CREAM (100 ML)',
    note: GLOBAL_ICECREAM_NOTE,
    items: [
      { name: 'Mango', price: 80 },
      { name: 'Fresh Anjeer', price: 80 },
      { name: 'Blue Berry', price: 80 },
    ],
  },
  {
    name: 'ICE CREAM THALI',
    note: 'Each Scoop 50ML',
    items: [
      { name: 'Mini Thali', price: 310 },
      { name: 'Classic Thali', price: 380 },
    ],
  },
  {
    name: 'SIGNATURE COLD COFFEE',
    note: '',
    items: [
      { name: 'Cold Coffee', price: 60 },
      { name: 'Cold Coffee With Ice-cream', price: 70 },
      { name: 'Cold Coffee With Crush', price: 70 },
    ],
  },
  {
    name: 'DELICIOUS LOCO',
    note: '',
    items: [
      { name: 'Coco Loco', price: 70 },
      { name: 'White Coco Loco', price: 80 },
      { name: 'Nutrella Loco', price: 90 },
      { name: 'Thunder Loco Fudge', price: 80 },
      { name: 'Coco Loco Burst', price: 90 },
    ],
  },
  {
    name: 'EXTRAS & SPECIALS',
    note: '',
    items: [
      { name: 'Fresh Waffle Cone', price: 10, isAddon: 1 },
      { name: 'Mineral Water', price: 10 },
      { name: 'Volcano Sizzling Brownie', price: 170 },
    ],
  },
];

export function seedMenu(db, { force = false } = {}) {
  const existingCount = db.prepare('SELECT COUNT(*) AS count FROM menu_categories').get().count;
  if (existingCount > 0 && !force) {
    return { skipped: true, categories: existingCount };
  }

  const insertCategory = db.prepare(
    'INSERT INTO menu_categories (name, note, sort_order) VALUES (?, ?, ?)'
  );
  const insertItem = db.prepare(
    `INSERT INTO menu_items (category_id, name, description, price, is_veg, is_addon, in_stock, sort_order)
     VALUES (?, ?, ?, ?, 1, ?, 1, ?)`
  );

  const tx = db.transaction(() => {
    if (force) {
      db.prepare('DELETE FROM menu_items').run();
      db.prepare('DELETE FROM menu_categories').run();
    }
    let totalItems = 0;
    MENU_SEED_DATA.forEach((cat, catIdx) => {
      const info = insertCategory.run(cat.name, cat.note || '', catIdx + 1);
      const categoryId = Number(info.lastInsertRowid);
      cat.items.forEach((item, itemIdx) => {
        insertItem.run(
          categoryId,
          item.name,
          item.description || '',
          item.price,
          item.isAddon ? 1 : 0,
          itemIdx + 1
        );
        totalItems += 1;
      });
    });
    return { skipped: false, categories: MENU_SEED_DATA.length, items: totalItems };
  });

  return tx();
}

// Allow standalone CLI execution: `npm run seed`
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const { db } = await import('./db.js');
  const res = seedMenu(db, { force: process.argv.includes('--force') });
  console.log('Seed result:', res);
}
