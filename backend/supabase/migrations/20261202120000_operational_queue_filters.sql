-- Staff reservation search gains an arrival range, room type and payment state, and each row
-- carries its payment state for the list. New inputs default to null, so callers sending only
-- the original six keep working while the frontend deploys.
drop function public.operational_queue(text,date,text,text,integer,boolean);
create function public.operational_queue(
 p_query text,p_date date,p_status text,p_source text,p_page integer,p_staying boolean,
 p_to date default null,p_room_type uuid default null,p_payment text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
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
 and (p_query='' or position(lower(p_query) in lower(r.reference))>0
  or position(lower(p_query) in lower(coalesce(r.guest_full_name,c.full_name,'')))>0
  or position(lower(p_query) in lower(coalesce(r.guest_email,'')))>0
  or position(p_query in coalesce(r.guest_phone,''))>0
  or lower(rm.room_number)=lower(p_query))
 ), filtered as (select * from matching where p_payment is null or payment_state=p_payment),
 paged as(select * from filtered order by created_at desc,id limit 20 offset (p_page-1)*20)
 select jsonb_build_object('count',(select count(*) from filtered),'rows',coalesce((select jsonb_agg((to_jsonb(p)-'original_request'-'room_id'-'check_in'-'check_out'-'rate_at_booking')||jsonb_build_object('room_bookings',jsonb_build_array(jsonb_build_object('room_id',p.room_id,'check_in',p.check_in,'check_out',p.check_out,'rate_at_booking',p.rate_at_booking))) order by p.created_at desc,p.id) from paged p),'[]'::jsonb)) into result;
 return result;
end $$;
revoke execute on function public.operational_queue(text,date,text,text,integer,boolean,date,uuid,text) from public,anon;
grant execute on function public.operational_queue(text,date,text,text,integer,boolean,date,uuid,text) to authenticated;
