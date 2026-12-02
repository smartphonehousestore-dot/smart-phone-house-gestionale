-- Smart Phone House: importazione iniziale vendite 1-2 dicembre 2026
-- Eseguire una sola volta nel SQL Editor del progetto Supabase.
-- Lo script è idempotente: source_ref impedisce di duplicare le righe se rieseguito.

alter table public.movements add column if not exists source_ref text;
create unique index if not exists movements_source_ref_uidx
  on public.movements(source_ref) where source_ref is not null;
alter table public.inventory add column if not exists source_ref text;
create unique index if not exists inventory_source_ref_uidx
  on public.inventory(source_ref) where source_ref is not null;

-- Vendite: il costo include il costo merce e, per l'iPhone 13 Pro, la batteria.
insert into public.movements(user_id,type,date,product,cost,amount,notes,source_ref)
select u.id, v.type, v.date::date, v.product, v.cost, v.amount, v.notes, v.source_ref
from auth.users u
cross join (values
 ('sale','2026-12-01','iPhone 18 Pro 256 GB azzurro',1120.00,1370.00,
  'Vendita. Regolamento: 500 EUR acconto il 1/12, 630 EUR valore permute, 240 EUR saldo da incassare il 16/12/2026. Utile merce realizzato: 250 EUR.','sph-sale-2026-12-01-iphone18pro'),
 ('sale','2026-12-02','iPhone 13 Pro 128 GB',240.00,350.00,
  'Vendita. Costo acquisto 200 EUR + sostituzione batteria 40 EUR. Utile realizzato: 110 EUR. Ulteriori 35 EUR promessi dal cliente per contributo riparazione fotocamera: NON ancora incassati, esclusi dal ricavo.','sph-sale-2026-12-02-iphone13pro')
) as v(type,date,product,cost,amount,notes,source_ref)
where lower(u.email)='smartphonehousestore@gmail.com'
on conflict (source_ref) where source_ref is not null do nothing;

-- Beni ricevuti in permuta il 1/12: restano in magazzino e l'utile è solo potenziale.
insert into public.inventory(user_id,product,quantity,unit_cost,expected_price,source_ref)
select u.id, v.product, 1, v.unit_cost, v.expected_price, v.source_ref
from auth.users u
cross join (values
 ('iPhone 16 Pro Max 256 GB - permuta 01/12/2026',600.00,820.00,'sph-stock-2026-12-01-iphone16promax'),
 ('Samsung A51 - permuta 01/12/2026 (batteria da sostituire)',44.00,125.00,'sph-stock-2026-12-01-samsunga51')
) as v(product,unit_cost,expected_price,source_ref)
where lower(u.email)='smartphonehousestore@gmail.com'
on conflict (source_ref) where source_ref is not null do nothing;

-- Verifica: deve mostrare 2 vendite e 2 articoli in magazzino.
select 'movimenti_importati' as verifica, count(*) as totale
from public.movements where source_ref like 'sph-sale-2026-12-%'
union all
select 'permute_in_magazzino', count(*)
from public.inventory where source_ref like 'sph-stock-2026-12-01-%';
