-- Safe to run more than once. Existing products and store settings are left intact.
insert into public.store_settings (
  singleton, store_name, currency, delivery_fee, free_delivery_threshold, estimate_min_minutes, estimate_max_minutes
)
values (true, 'QuickKart', 'INR', 25, 499, 30, 45)
on conflict (singleton) do nothing;

insert into public.products (name, description, category, unit, price, mrp, emoji, stock_quantity, low_stock_threshold)
select seed.name, seed.description, seed.category, seed.unit, seed.price, seed.mrp, seed.emoji, seed.stock_quantity, seed.low_stock_threshold
from (values
  ('Kashmiri apples','Crisp, sweet and hand-picked','Fruits & vegetables','4 pcs · 600 g',149.00,179.00,'🍎',38,5),
  ('Robusta bananas','Naturally ripened, locally sourced','Fruits & vegetables','6 pcs',49.00,60.00,'🍌',64,8),
  ('Hass avocado','Creamy and ready to enjoy','Fruits & vegetables','1 pc · 200 g',89.00,110.00,'🥑',19,5),
  ('Farm-fresh tomatoes','Juicy red salad tomatoes','Fruits & vegetables','500 g',34.00,42.00,'🍅',52,10),
  ('Toned milk','Pasteurised · keep refrigerated','Dairy & breakfast','1 L pouch',62.00,65.00,'🥛',42,8),
  ('Farm eggs','Protein-rich brown eggs','Dairy & breakfast','6 pcs',72.00,84.00,'🥚',23,6),
  ('Classic thick curd','Set fresh every morning','Dairy & breakfast','400 g tub',48.00,55.00,'🥣',25,6),
  ('Whole wheat bread','Soft, wholesome everyday loaf','Dairy & breakfast','400 g loaf',45.00,50.00,'🍞',30,6),
  ('Sea salt kettle chips','Small-batch · extra crunchy','Snacks & treats','150 g pack',79.00,99.00,'🥔',28,5),
  ('Dark chocolate bites','Rich cocoa, little square joy','Snacks & treats','100 g bar',110.00,130.00,'🍫',16,4),
  ('Butter cookies','A lovely little tea-time treat','Snacks & treats','200 g pack',65.00,75.00,'🍪',24,5),
  ('Cold-pressed orange juice','No added sugar · keep chilled','Drinks','250 ml bottle',85.00,99.00,'🍊',18,4),
  ('House blend coffee','Smooth medium roast grounds','Pantry staples','200 g pouch',249.00,299.00,'☕',15,3),
  ('Everyday basmati rice','Aromatic long-grain rice','Pantry staples','1 kg bag',139.00,159.00,'🍚',41,6),
  ('Lemon dish wash','Tough on grease, easy rinse','Home care','500 ml bottle',99.00,115.00,'🧼',12,4)
) as seed(name,description,category,unit,price,mrp,emoji,stock_quantity,low_stock_threshold)
where not exists (select 1 from public.products p where lower(p.name) = lower(seed.name));
