-- Same rules, evaluated once per query: wrapping the calls in (select ...) lets Postgres
-- compute the user and role checks up front instead of once per row (Supabase lint 0003).
alter policy own_profile on public.profiles using(id=(select auth.uid()) or (select private.is_staff()));
alter policy own_role on public.staff_roles using(user_id=(select auth.uid()));
alter policy own_reservations on public.reservations using((select private.is_admin())
 or ((select private.is_staff()) and status<>'draft')
 or ((not (select private.is_staff())) and customer_id=(select auth.uid()) and booking_source='customer_online'));
alter policy own_orders on public.orders using(customer_id=(select auth.uid()) or (select private.is_staff()));
alter policy own_notifications on public.notifications using(recipient_id=(select auth.uid()));
alter policy own_staff_logs on public.audit_logs using(actor_id=(select auth.uid()) and (select private.is_staff()));
