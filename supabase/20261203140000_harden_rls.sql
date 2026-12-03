-- Limit public access to the storefront product catalogue.
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.customers enable row level security;
alter table public.campaigns enable row level security;
alter table public.expenses enable row level security;

revoke all on public.products from public, anon, authenticated;
revoke all on public.orders from public, anon, authenticated;
revoke all on public.customers from public, anon, authenticated;
revoke all on public.campaigns from public, anon, authenticated;
revoke all on public.expenses from public, anon, authenticated;

grant select on public.products to anon, authenticated;
grant all on public.products to service_role;
grant all on public.orders to service_role;
grant all on public.customers to service_role;
grant all on public.campaigns to service_role;
grant all on public.expenses to service_role;
grant usage, select on all sequences in schema public to service_role;

drop policy if exists "Public can read products" on public.products;
create policy "Public can read products"
  on public.products
  for select
  to anon, authenticated
  using (true);
