-- Room booking numbers restart every Manila day: R-20261203-1, R-20261203-2, then R-20261204-1.
-- Table bookings keep their running T-N. A number without its date can now match several room bookings,
-- so one-booking lookups (guest lookup, staff orders/room charges) need it to match exactly one.
-- Renumbering sends no emails: notify_booking only reacts to status or version changes.

create table private.daily_reference_counters(day date primary key, last integer not null check (last > 0));
revoke all on private.daily_reference_counters from public, anon, authenticated;

create or replace function private.prefix_reference() returns trigger
language plpgsql security definer set search_path='' as $$
declare d date := (now() at time zone 'Asia/Manila')::date; n integer;
begin
 if new.reference ~ '^[0-9]+$' then
  if new.kind = 'hotel' then
   -- The row lock taken by the upsert queues same-day bookings; a rolled-back booking returns its number.
   insert into private.daily_reference_counters as c(day,last) values(d,1)
   on conflict(day) do update set last=c.last+1 returning last into n;
   new.reference := 'R-'||to_char(d,'YYYYMMDD')||'-'||n;
  else
   new.reference := 'T-'||new.reference;
  end if;
 end if;
 return new;
end $$;
revoke execute on function private.prefix_reference() from public,anon,authenticated;

-- Past room bookings: 1, 2, 3... within the Manila day they were booked, oldest first.
-- Two steps, so a new number never collides with an old one that has not moved yet.
update public.reservations set reference='TMP-'||id where kind='hotel' and reference ~ '^R-[0-9]{8}-[0-9]+$';
with numbered as (
 select id, created_at at time zone 'Asia/Manila' as local,
  row_number() over (partition by (created_at at time zone 'Asia/Manila')::date order by created_at, id) as n
 from public.reservations where kind='hotel' and reference like 'TMP-%')
update public.reservations r set reference='R-'||to_char(x.local,'YYYYMMDD')||'-'||x.n from numbered x where r.id=x.id;
insert into private.daily_reference_counters(day,last)
select to_date(split_part(reference,'-',2),'YYYYMMDD'), max(split_part(reference,'-',3)::integer)
from public.reservations where kind='hotel' and reference ~ '^R-[0-9]{8}-[0-9]+$' group by 1;

create or replace function private.find_guest_booking(p_first text,p_last text,p_reference text,p_ip text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.reservations; stored text;
 first text:=lower(regexp_replace(btrim(p_first),'\s+',' ','g')); last text:=lower(regexp_replace(btrim(p_last),'\s+',' ','g'));
begin
 if nullif(p_ip,'') is null or coalesce(first,'')='' or coalesce(last,'')='' or length(first)>50 or length(last)>50
  or length(p_reference)>32 then raise exception 'INVALID_INPUT';end if;
 if (select count(*) from private.guest_lookup_attempts where ip=p_ip and at>now()-interval '1 hour')>=10 then raise exception 'RATE_LIMITED';end if;
 insert into private.guest_lookup_attempts(ip) values(p_ip);
 -- Room numbers restart each day, so a number without its date can match several bookings: then nothing is shown.
 begin
  select * into strict r from public.reservations where private.reference_matches(reference,p_reference)
   and booking_source in('guest_online','staff_guest');
 exception when no_data_found or too_many_rows then return null;
 end;
 -- The form stored one full name: first name must start it and last name end it; middle names may sit between.
 -- A one-word name (e.g. "Cher") matches when it is given as both first and last name.
 stored:=lower(regexp_replace(btrim(r.guest_full_name),'\s+',' ','g'));
 if not (stored=first||' '||last or (first=last and stored=first) or (left(stored,length(first)+1)=first||' ' and right(stored,length(last)+1)=' '||last)) then return null;end if;
 return jsonb_build_object('reference',r.reference,'kind',r.kind,'status',r.status,'guests',r.guests,'total',r.total,'created_at',r.created_at,
  'payable',private.guest_payable(r),
  'stay',(select jsonb_build_object('room',t.name||' · Room '||rm.room_number,'check_in',b.check_in,'check_out',b.check_out)
   from public.room_bookings b join public.rooms rm on rm.id=b.room_id join public.room_types t on t.id=rm.room_type_id where b.reservation_id=r.id),
  'table',(select jsonb_build_object('table',tb.table_number,'start_at',x.start_at)
   from public.table_bookings x join public.restaurant_tables tb on tb.id=x.table_id where x.reservation_id=r.id),
  'history',(select coalesce(jsonb_agg(jsonb_build_object('action',a.action,'at',a.occurred_at) order by a.occurred_at),'[]'::jsonb)
   from public.audit_logs a where a.record_id=r.id));
end $$;

create or replace function private.create_order(p_items jsonb, p_reservation_reference text, p_note text, p_key uuid, p_room_number text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.orders; r public.reservations; room uuid; n integer;
begin
 if not private.is_staff() then raise exception 'FORBIDDEN';end if;
 if p_key is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 30
  or length(p_note)>200 or (nullif(btrim(p_reservation_reference),'') is not null and nullif(btrim(p_room_number),'') is not null) then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_key::text,0));
 select * into o from public.orders where staff_id=u and idempotency_key=p_key;
 if found then return to_jsonb(o);end if;
 if nullif(btrim(p_room_number),'') is not null then
  -- The stay checked in to the room now; if an earlier guest was never checked out, the latest arrival wins.
  select x.* into r from public.reservations x join public.room_bookings b on b.reservation_id=x.id join public.rooms rm on rm.id=b.room_id
  where rm.room_number=btrim(p_room_number) and x.status='checked_in' order by b.check_in desc limit 1;
  if not found then raise exception 'NO_CURRENT_STAY';end if;
  select room_id into room from public.room_bookings where reservation_id=r.id;
 elsif nullif(btrim(p_reservation_reference),'') is not null then
  begin
   select * into strict r from public.reservations where private.reference_matches(reference,p_reservation_reference);
  exception
   when no_data_found then raise exception 'NOT_FOUND';
   -- Room numbers restart each day: R-4 alone can be several bookings, so staff type the full number.
   when too_many_rows then raise exception 'AMBIGUOUS_REFERENCE';
  end;
 end if;
 insert into public.orders(customer_id,reservation_id,room_id,staff_id,total,note,idempotency_key)
 values(r.customer_id,r.id,room,u,0,nullif(btrim(p_note),''),p_key) returning * into o;
 insert into public.order_items(order_id,menu_item_id,name,unit_price,quantity)
 select o.id,m.id,m.name,m.price,(x->>'quantity')::integer from jsonb_array_elements(p_items) x
 join public.menu_items m on m.id=(x->>'item')::uuid and m.available;
 get diagnostics n=row_count;
 if n<>jsonb_array_length(p_items) then raise exception 'INVALID_INPUT';end if;
 update public.orders set total=(select sum(unit_price*quantity) from public.order_items where order_id=o.id) where id=o.id returning * into o;
 perform private.log('order_created',o.id,null,to_jsonb(o)||jsonb_build_object('items',p_items));
 return to_jsonb(o);
exception when invalid_text_representation or numeric_value_out_of_range or check_violation or unique_violation then raise exception 'INVALID_INPUT';
end $$;

create or replace function public.operational_queue(p_query text, p_date date, p_status text, p_source text, p_page integer, p_staying boolean, p_to date default null, p_room_type uuid default null, p_payment text default null) returns jsonb language plpgsql set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'UNAUTHORIZED';end if;
 if not private.is_staff() then raise exception 'FORBIDDEN';end if;
 if p_query is null or length(p_query)>100 or p_page is null or p_page not between 1 and 10000 or p_staying is null
  or (p_status is not null and p_status not in('pending','confirmed','checked_in','completed','cancelled','expired'))
  or (p_source is not null and p_source not in('customer_online','staff_guest','guest_online'))
  or (p_payment is not null and p_payment not in('unpaid','deposit','paid','review','refunded'))
  or (p_to is not null and (p_date is null or p_to<p_date or p_to-p_date>366)) then raise exception 'INVALID_INPUT';end if;
 with matching as (
 select r.*,c.full_name customer_name,a.full_name creator_name,b.room_id,b.check_in,b.check_out,b.rate_at_booking,rm.room_number,t.name room_type_name,
  m.paid_amount,
  -- One state per booking: money waiting on staff first, then how much of the total is in.
  -- A part-refunded payment stays 'paid', so any succeeded refund on a dead booking counts as refunded.
  case when m.in_review then 'review'
   when m.refunded and r.status in('cancelled','expired') then 'refunded'
   when m.paid_amount>0 and m.paid_amount>=r.total then 'paid'
   when m.paid_amount>0 then 'deposit'
   when m.refunded then 'refunded'
   else 'unpaid' end payment_state
 from public.reservations r join public.room_bookings b on b.reservation_id=r.id join public.rooms rm on rm.id=b.room_id join public.room_types t on t.id=rm.room_type_id left join public.profiles c on c.id=r.customer_id left join public.profiles a on a.id=r.created_by
 cross join lateral (select coalesce(sum(p.amount_paid) filter (where p.status='paid'),0) paid_amount,
  coalesce(bool_or(p.status='review'),false) in_review,coalesce(bool_or(p.status='refunded' or exists(select 1 from public.refunds f where f.payment_id=p.id and f.status='succeeded')),false) refunded
  from public.payments p where p.reservation_id=r.id) m
 where r.kind='hotel' and r.status<>'draft' and (p_status is null or r.status=p_status) and (p_source is null or r.booking_source=p_source)
 and (p_room_type is null or rm.room_type_id=p_room_type)
 and (p_date is null
  or (p_to is not null and b.check_in between p_date and p_to)
  or (p_to is null and not p_staying and b.check_in=p_date)
  or (p_to is null and p_staying and b.check_in<=p_date and b.check_out>p_date))
 -- A booking number is matched as one: R-20261203-4 is that booking, R-4 or 4 every booking numbered 4
 -- (not 14 or 40). Other text (a date such as 20261203, 1203-4, a name) matches part of the number.
 and (p_query='' or private.reference_matches(r.reference,p_query)
  or (p_query !~* '^(?:[RT]-?)?(?:[0-9]{8}-)?0*[1-9][0-9]{0,6}$' and position(lower(p_query) in lower(r.reference))>0)
  or position(lower(p_query) in lower(coalesce(r.guest_full_name,c.full_name,'')))>0
  or position(lower(p_query) in lower(coalesce(r.guest_email,'')))>0
  or position(p_query in coalesce(r.guest_phone,''))>0
  or lower(rm.room_number)=lower(p_query))
 ), filtered as (select * from matching where p_payment is null or payment_state=p_payment),
 paged as(select * from filtered order by created_at desc,id limit 20 offset (p_page-1)*20)
 select jsonb_build_object('count',(select count(*) from filtered),'rows',coalesce((select jsonb_agg((to_jsonb(p)-'original_request'-'room_id'-'check_in'-'check_out'-'rate_at_booking')||jsonb_build_object('room_bookings',jsonb_build_array(jsonb_build_object('room_id',p.room_id,'check_in',p.check_in,'check_out',p.check_out,'rate_at_booking',p.rate_at_booking))) order by p.created_at desc,p.id) from paged p),'[]'::jsonb)) into result;
 return result;
end $$;
