-- Pro Hub security lockdown (2026-12-07)
--
-- Holes this closes:
--   1. Any signed-in account could update its own profile's role / approved / business_id
--      (e.g. make itself super_admin). Now a trigger only lets super admins, and business
--      admins inside their own business, change those fields.
--   2. Sign-up trusted the "role" sent by the browser (anyone could sign up as admin).
--      Sign-up now only creates plain users, or customers that a business already has on file.
--   3. Every signed-in account could read and edit every business's customers.
--   4. Feed posts / comments / likes and tasks were open to anyone (even signed out).
--   5. A customer-portal account linked to a business could read that business's invoices,
--      appointments, shifts and time entries. Staff access now requires an approved staff role.
--
-- What keeps working: staff screens (scoped to their business), super admin (everything),
-- the customer portal (own appointments, invoices, history, profile), public booking,
-- public forms, certificate verification and public VIN history.
--
-- Rollback: supabase/rollback/20261207_before_rls_lockdown.sql

begin;

-- 1. Who am I? Only approved staff get a business; unapproved accounts get no role. ----------
create or replace function public.get_my_business_id()
returns uuid language sql stable security definer set search_path = public as $$
  select business_id from profiles
  where id = auth.uid() and approved and role in ('user', 'admin', 'super_admin')
$$;

create or replace function public.get_my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and approved
$$;

-- 2. Sign-up: plain users, or customers a business already has on file. ---------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  meta_role text := coalesce(new.raw_user_meta_data->>'role', 'user');
  meta_business_id uuid;
begin
  begin
    meta_business_id := (new.raw_user_meta_data->>'business_id')::uuid;
  exception when others then
    meta_business_id := null;
  end;

  -- the browser can only ask for these two; admin roles are granted by an admin
  if meta_role not in ('user', 'customer') then
    meta_role := 'user';
  end if;

  -- a customer is only linked to a business that already has them (same email) on file
  if meta_role = 'customer' and not exists (
    select 1 from customers c
    where c.business_id = meta_business_id and lower(c.email) = lower(new.email)
  ) then
    meta_business_id := null;
  end if;
  if meta_role = 'user' then
    meta_business_id := null;
  end if;

  insert into profiles (id, display_name, email, role, business_id, approved)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    new.email,
    meta_role,
    meta_business_id,
    meta_role = 'customer'
  )
  on conflict (id) do nothing;

  if meta_role = 'customer' and meta_business_id is not null then
    update customers
    set profile_id = new.id
    where lower(email) = lower(new.email)
      and business_id = meta_business_id
      and profile_id is null;
  end if;

  return new;
exception when others then
  -- never block auth user creation because of a profile error
  return new;
end;
$$;

-- 3. Profile privileges: role, approval, business and email are admin-only. ---------------
create or replace function public.protect_profile_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me_role text;
  me_biz uuid;
begin
  -- server-side code (service role, migrations, security-definer functions) is trusted
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  select role, business_id into me_role, me_biz
  from profiles where id = auth.uid() and approved;

  if me_role = 'super_admin' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- the app's fallback when the sign-up trigger missed: a plain, unapproved user for yourself
    if new.id is distinct from auth.uid() then
      raise exception 'You can only create your own profile' using errcode = '42501';
    end if;
    new.role := 'user';
    new.approved := false;
    new.business_id := null;
    return new;
  end if;

  if new.email is distinct from old.email then
    raise exception 'Email can only be changed by an administrator' using errcode = '42501';
  end if;

  if new.role is distinct from old.role
     or new.approved is distinct from old.approved
     or new.business_id is distinct from old.business_id then
    -- a business admin may approve / revoke / promote staff inside their own business
    if me_role = 'admin'
       and new.id <> auth.uid()
       and old.business_id = me_biz
       and new.business_id is not distinct from old.business_id
       and old.role in ('user', 'admin')
       and new.role in ('user', 'admin') then
      return new;
    end if;
    raise exception 'Only an administrator can change roles, approval or business' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_profile_privileges on public.profiles;
create trigger protect_profile_privileges
  before insert or update on public.profiles
  for each row execute function public.protect_profile_privileges();

drop policy if exists "service role can insert profiles" on public.profiles;
create policy "users can insert own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid());

-- 4. Customers: only staff of that business (or the customer themself). -------------------
drop policy if exists "authenticated users can view customers" on public.customers;
drop policy if exists "authenticated users can update customers" on public.customers;
drop policy if exists "authenticated users can upsert customers" on public.customers;
-- staff_view_customers / staff_insert_customers / staff_update_customers and
-- customer_view_own / customer_update_own stay as they are.

-- portal accounts still see the name and logo of the business they're a customer of
create policy "customers can view their business" on public.businesses
  for select using (
    id = (select p.business_id from profiles p where p.id = auth.uid() and p.role = 'customer')
  );

-- 5. Business-scoped tables: approved staff of that business only. -------------------------
drop policy if exists appointments_business on public.appointments;
create policy appointments_business on public.appointments for all
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin')
  with check (business_id = get_my_business_id() or get_my_role() = 'super_admin');

-- portal customers could only cancel a booking through the old (too wide) business policy;
-- give them that directly, for their own appointments only
drop policy if exists customer_update_own_appointments on public.appointments;
create policy customer_update_own_appointments on public.appointments for update
  using (customer_email in (select p.email from profiles p where p.id = auth.uid() and p.role = 'customer')
         or customer_phone in (select c.phone from customers c where c.profile_id = auth.uid()));

drop policy if exists invoices_business on public.invoices;
create policy invoices_business on public.invoices for all
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin')
  with check (business_id = get_my_business_id() or get_my_role() = 'super_admin');

drop policy if exists shifts_business on public.shifts;
create policy shifts_business on public.shifts for all
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin')
  with check (business_id = get_my_business_id() or get_my_role() = 'super_admin');

drop policy if exists time_entries_business on public.time_entries;
create policy time_entries_business on public.time_entries for all
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin')
  with check (business_id = get_my_business_id() or get_my_role() = 'super_admin');

drop policy if exists business_hours_write on public.business_hours;
create policy business_hours_write on public.business_hours for all
  using ((business_id = get_my_business_id() and get_my_role() = 'admin') or get_my_role() = 'super_admin')
  with check ((business_id = get_my_business_id() and get_my_role() = 'admin') or get_my_role() = 'super_admin');

drop policy if exists "Users can insert maintenance lookups in their business" on public.maintenance_lookups;
drop policy if exists "Users can view maintenance lookups in their business" on public.maintenance_lookups;
create policy "Users can insert maintenance lookups in their business" on public.maintenance_lookups
  for insert with check (business_id = get_my_business_id());
create policy "Users can view maintenance lookups in their business" on public.maintenance_lookups
  for select using (business_id = get_my_business_id());

drop policy if exists "Users can insert parts orders in their business" on public.parts_orders;
drop policy if exists "Users can update parts orders in their business" on public.parts_orders;
drop policy if exists "Users can view parts orders in their business" on public.parts_orders;
create policy "Users can insert parts orders in their business" on public.parts_orders
  for insert with check (business_id = get_my_business_id());
create policy "Users can update parts orders in their business" on public.parts_orders
  for update using (business_id = get_my_business_id());
create policy "Users can view parts orders in their business" on public.parts_orders
  for select using (business_id = get_my_business_id());

drop policy if exists "Users can insert recall lookups in their business" on public.recall_lookups;
drop policy if exists "Users can view recall lookups in their business" on public.recall_lookups;
create policy "Users can insert recall lookups in their business" on public.recall_lookups
  for insert with check (business_id = get_my_business_id());
create policy "Users can view recall lookups in their business" on public.recall_lookups
  for select using (business_id = get_my_business_id());

drop policy if exists "Users can insert repair guides in their business" on public.repair_guides;
drop policy if exists "Users can view repair guides in their business" on public.repair_guides;
create policy "Users can insert repair guides in their business" on public.repair_guides
  for insert with check (business_id = get_my_business_id());
create policy "Users can view repair guides in their business" on public.repair_guides
  for select using (business_id = get_my_business_id());

drop policy if exists "Users can insert repair lookups in their business" on public.repair_lookups;
drop policy if exists "Users can view repair lookups in their business" on public.repair_lookups;
create policy "Users can insert repair lookups in their business" on public.repair_lookups
  for insert with check (business_id = get_my_business_id());
create policy "Users can view repair lookups in their business" on public.repair_lookups
  for select using (business_id = get_my_business_id());

-- 6. Feed: your business only; delete your own (admins can delete any in their business). -----
drop policy if exists feed_posts_read on public.feed_posts;
drop policy if exists feed_posts_insert on public.feed_posts;
drop policy if exists feed_posts_update on public.feed_posts;
drop policy if exists feed_posts_delete on public.feed_posts;
create policy feed_posts_read on public.feed_posts for select
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin');
create policy feed_posts_insert on public.feed_posts for insert
  with check (author_id = auth.uid() and (business_id = get_my_business_id() or get_my_role() = 'super_admin'));
create policy feed_posts_update on public.feed_posts for update
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin');
create policy feed_posts_delete on public.feed_posts for delete
  using ((business_id = get_my_business_id() and (author_id = auth.uid() or get_my_role() = 'admin'))
         or get_my_role() = 'super_admin');

drop policy if exists feed_comments_read on public.feed_comments;
drop policy if exists feed_comments_insert on public.feed_comments;
drop policy if exists feed_comments_delete on public.feed_comments;
create policy feed_comments_read on public.feed_comments for select
  using (exists (select 1 from feed_posts p where p.id = post_id));
create policy feed_comments_insert on public.feed_comments for insert
  with check (author_id = auth.uid() and exists (select 1 from feed_posts p where p.id = post_id));
create policy feed_comments_delete on public.feed_comments for delete
  using (author_id = auth.uid() or get_my_role() = 'super_admin'
         or (get_my_role() = 'admin' and exists (select 1 from feed_posts p where p.id = post_id)));

drop policy if exists feed_likes_read on public.feed_likes;
drop policy if exists feed_likes_insert on public.feed_likes;
drop policy if exists feed_likes_delete on public.feed_likes;
create policy feed_likes_read on public.feed_likes for select
  using (exists (select 1 from feed_posts p where p.id = post_id));
create policy feed_likes_insert on public.feed_likes for insert
  with check (user_id = auth.uid() and exists (select 1 from feed_posts p where p.id = post_id));
create policy feed_likes_delete on public.feed_likes for delete
  using (user_id = auth.uid());

-- 7. Tasks: your business only. ---------------------------------------------------------
drop policy if exists tasks_read on public.tasks;
drop policy if exists tasks_insert on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists tasks_delete on public.tasks;
create policy tasks_read on public.tasks for select
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin');
create policy tasks_insert on public.tasks for insert
  with check (business_id = get_my_business_id() or get_my_role() = 'super_admin');
create policy tasks_update on public.tasks for update
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin')
  with check (business_id = get_my_business_id() or get_my_role() = 'super_admin');
create policy tasks_delete on public.tasks for delete
  using (business_id = get_my_business_id() or get_my_role() = 'super_admin');

-- 8. Vehicles: the VIN registry stays readable (public VIN history), but only approved staff write.
drop policy if exists "authenticated users can insert vehicles" on public.vehicles;
drop policy if exists "authenticated users can update vehicles" on public.vehicles;
drop policy if exists "Users can insert vehicles in their business" on public.vehicles;
drop policy if exists "Users can update vehicles in their business" on public.vehicles;
create policy "staff can insert vehicles" on public.vehicles for insert to authenticated
  with check (get_my_business_id() is not null or get_my_role() = 'super_admin');
create policy "staff can update vehicles" on public.vehicles for update to authenticated
  using (get_my_business_id() is not null or get_my_role() = 'super_admin')
  with check (get_my_business_id() is not null or get_my_role() = 'super_admin');

commit;
