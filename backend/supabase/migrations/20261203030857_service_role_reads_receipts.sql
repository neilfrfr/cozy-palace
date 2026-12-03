-- The payment email loads its receipt with the server key; prod had lost these reads (local had them by default).
grant select on public.payments, public.refunds, public.room_types to service_role;
