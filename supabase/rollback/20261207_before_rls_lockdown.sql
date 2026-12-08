-- ROLLBACK for 20261207000000_rls_lockdown.sql
-- The exact policies and functions as they were on 2026-12-07, before the lockdown.
-- Running this file puts every changed rule back. It re-opens the security holes, so only
-- use it if the lockdown breaks something and you need the old behavior immediately.

begin;

drop trigger if exists protect_profile_privileges on public.profiles;
drop function if exists public.protect_profile_privileges();

-- functions -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_business_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT business_id FROM profiles WHERE id = auth.uid()
$function$;

CREATE OR REPLACE FUNCTION public.get_my_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  SELECT role FROM profiles WHERE id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  meta_role TEXT;
  meta_business_id UUID;
BEGIN
  meta_role := COALESCE(NEW.raw_user_meta_data->>'role', 'user');

  -- Safe UUID cast
  BEGIN
    meta_business_id := (NEW.raw_user_meta_data->>'business_id')::UUID;
  EXCEPTION WHEN others THEN
    meta_business_id := NULL;
  END;

  -- Validate role
  IF meta_role NOT IN ('super_admin', 'admin', 'user', 'customer') THEN
    meta_role := 'user';
  END IF;

  INSERT INTO profiles (id, display_name, email, role, business_id, approved)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    meta_role,
    meta_business_id,
    CASE WHEN meta_role = 'customer' THEN true ELSE false END
  )
  ON CONFLICT (id) DO NOTHING;

  -- If customer role, link to existing customer record by email
  IF meta_role = 'customer' AND meta_business_id IS NOT NULL THEN
    UPDATE customers
    SET profile_id = NEW.id
    WHERE email = NEW.email
      AND business_id = meta_business_id
      AND profile_id IS NULL;
  END IF;

  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Never block auth user creation due to profile errors
  RETURN NEW;
END;
$function$;

-- drop the lockdown's policies ------------------------------------------------
drop policy if exists "users can insert own profile" on public.profiles;
drop policy if exists "customers can view their business" on public.businesses;
drop policy if exists appointments_business on public.appointments;
drop policy if exists customer_update_own_appointments on public.appointments;
drop policy if exists invoices_business on public.invoices;
drop policy if exists shifts_business on public.shifts;
drop policy if exists time_entries_business on public.time_entries;
drop policy if exists business_hours_write on public.business_hours;
drop policy if exists "Users can insert maintenance lookups in their business" on public.maintenance_lookups;
drop policy if exists "Users can view maintenance lookups in their business" on public.maintenance_lookups;
drop policy if exists "Users can insert parts orders in their business" on public.parts_orders;
drop policy if exists "Users can update parts orders in their business" on public.parts_orders;
drop policy if exists "Users can view parts orders in their business" on public.parts_orders;
drop policy if exists "Users can insert recall lookups in their business" on public.recall_lookups;
drop policy if exists "Users can view recall lookups in their business" on public.recall_lookups;
drop policy if exists "Users can insert repair guides in their business" on public.repair_guides;
drop policy if exists "Users can view repair guides in their business" on public.repair_guides;
drop policy if exists "Users can insert repair lookups in their business" on public.repair_lookups;
drop policy if exists "Users can view repair lookups in their business" on public.repair_lookups;
drop policy if exists feed_posts_read on public.feed_posts;
drop policy if exists feed_posts_insert on public.feed_posts;
drop policy if exists feed_posts_update on public.feed_posts;
drop policy if exists feed_posts_delete on public.feed_posts;
drop policy if exists feed_comments_read on public.feed_comments;
drop policy if exists feed_comments_insert on public.feed_comments;
drop policy if exists feed_comments_delete on public.feed_comments;
drop policy if exists feed_likes_read on public.feed_likes;
drop policy if exists feed_likes_insert on public.feed_likes;
drop policy if exists feed_likes_delete on public.feed_likes;
drop policy if exists tasks_read on public.tasks;
drop policy if exists tasks_insert on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists tasks_delete on public.tasks;
drop policy if exists "staff can insert vehicles" on public.vehicles;
drop policy if exists "staff can update vehicles" on public.vehicles;

-- original policies -----------------------------------------------------------
CREATE POLICY appointments_business ON public.appointments AS PERMISSIVE FOR ALL TO public USING (((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))) OR (EXISTS ( SELECT 1 FROM profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'super_admin'::text))))));
CREATE POLICY business_hours_write ON public.business_hours AS PERMISSIVE FOR ALL TO public USING (((business_id IN ( SELECT profiles.business_id FROM profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = ANY (ARRAY['admin'::text, 'super_admin'::text]))))) OR (EXISTS ( SELECT 1 FROM profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'super_admin'::text))))));
CREATE POLICY "authenticated users can update customers" ON public.customers AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() IS NOT NULL));
CREATE POLICY "authenticated users can upsert customers" ON public.customers AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() IS NOT NULL));
CREATE POLICY "authenticated users can view customers" ON public.customers AS PERMISSIVE FOR SELECT TO public USING ((auth.uid() IS NOT NULL));
CREATE POLICY feed_comments_delete ON public.feed_comments AS PERMISSIVE FOR DELETE TO public USING (true);
CREATE POLICY feed_comments_insert ON public.feed_comments AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY feed_comments_read ON public.feed_comments AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY feed_likes_delete ON public.feed_likes AS PERMISSIVE FOR DELETE TO public USING (true);
CREATE POLICY feed_likes_insert ON public.feed_likes AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY feed_likes_read ON public.feed_likes AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY feed_posts_delete ON public.feed_posts AS PERMISSIVE FOR DELETE TO public USING (true);
CREATE POLICY feed_posts_insert ON public.feed_posts AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY feed_posts_read ON public.feed_posts AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY feed_posts_update ON public.feed_posts AS PERMISSIVE FOR UPDATE TO public USING (true);
CREATE POLICY invoices_business ON public.invoices AS PERMISSIVE FOR ALL TO public USING (((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))) OR (EXISTS ( SELECT 1 FROM profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'super_admin'::text))))));
CREATE POLICY "Users can insert maintenance lookups in their business" ON public.maintenance_lookups AS PERMISSIVE FOR INSERT TO public WITH CHECK ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view maintenance lookups in their business" ON public.maintenance_lookups AS PERMISSIVE FOR SELECT TO public USING ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can insert parts orders in their business" ON public.parts_orders AS PERMISSIVE FOR INSERT TO public WITH CHECK ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update parts orders in their business" ON public.parts_orders AS PERMISSIVE FOR UPDATE TO public USING ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view parts orders in their business" ON public.parts_orders AS PERMISSIVE FOR SELECT TO public USING ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "service role can insert profiles" ON public.profiles AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY "Users can insert recall lookups in their business" ON public.recall_lookups AS PERMISSIVE FOR INSERT TO public WITH CHECK ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view recall lookups in their business" ON public.recall_lookups AS PERMISSIVE FOR SELECT TO public USING ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can insert repair guides in their business" ON public.repair_guides AS PERMISSIVE FOR INSERT TO public WITH CHECK ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view repair guides in their business" ON public.repair_guides AS PERMISSIVE FOR SELECT TO public USING ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can insert repair lookups in their business" ON public.repair_lookups AS PERMISSIVE FOR INSERT TO public WITH CHECK ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can view repair lookups in their business" ON public.repair_lookups AS PERMISSIVE FOR SELECT TO public USING ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY shifts_business ON public.shifts AS PERMISSIVE FOR ALL TO public USING (((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))) OR (EXISTS ( SELECT 1 FROM profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'super_admin'::text))))));
CREATE POLICY tasks_delete ON public.tasks AS PERMISSIVE FOR DELETE TO public USING (true);
CREATE POLICY tasks_insert ON public.tasks AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
CREATE POLICY tasks_read ON public.tasks AS PERMISSIVE FOR SELECT TO public USING (true);
CREATE POLICY tasks_update ON public.tasks AS PERMISSIVE FOR UPDATE TO public USING (true);
CREATE POLICY time_entries_business ON public.time_entries AS PERMISSIVE FOR ALL TO public USING (((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))) OR (EXISTS ( SELECT 1 FROM profiles WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'super_admin'::text))))));
CREATE POLICY "Users can insert vehicles in their business" ON public.vehicles AS PERMISSIVE FOR INSERT TO public WITH CHECK ((business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid()))));
CREATE POLICY "Users can update vehicles in their business" ON public.vehicles AS PERMISSIVE FOR UPDATE TO public USING (((business_id IS NULL) OR (business_id IN ( SELECT profiles.business_id FROM profiles WHERE (profiles.id = auth.uid())))));
CREATE POLICY "authenticated users can insert vehicles" ON public.vehicles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated users can update vehicles" ON public.vehicles AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

commit;
