-- Every room booking reads R-YYYYMMDD-N: the Manila date it was booked, then its number.
-- R-N bookings keep their number. Older CP- room bookings (all finished) take the next numbers in booking order.
-- Changing the reference sends no emails: notify_booking only reacts to status or version changes.
update public.reservations
set reference='R-'||to_char(created_at at time zone 'Asia/Manila','YYYYMMDD')||'-'||substr(reference,3)
where kind='hotel' and reference ~ '^R-[0-9]+$';

do $$
declare x record;
begin
 for x in select id from public.reservations where kind='hotel' and reference like 'CP-%' order by created_at,id loop
  update public.reservations
  set reference='R-'||to_char(created_at at time zone 'Asia/Manila','YYYYMMDD')||'-'||nextval('private.reservation_reference_seq')
  where id=x.id;
 end loop;
end $$;

-- Guests may type the full number, or the R-42 / bare 42 from older emails. Room and table bookings share one
-- number sequence, so the number alone still finds one booking; a typed date must match the stored one.
create or replace function private.find_guest_booking(p_first text,p_last text,p_reference text,p_ip text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.reservations; stored text; lookup_reference text; typed text[];
 first text:=lower(regexp_replace(btrim(p_first),'\s+',' ','g')); last text:=lower(regexp_replace(btrim(p_last),'\s+',' ','g'));
begin
 if nullif(p_ip,'') is null or coalesce(first,'')='' or coalesce(last,'')='' or length(first)>50 or length(last)>50
  or length(p_reference)>32 then raise exception 'INVALID_INPUT';end if;
 if (select count(*) from private.guest_lookup_attempts where ip=p_ip and at>now()-interval '1 hour')>=10 then raise exception 'RATE_LIMITED';end if;
 insert into private.guest_lookup_attempts(ip) values(p_ip);
 lookup_reference:=upper(btrim(p_reference));
 -- [1] the optional date, [2] the number without leading zeros; both are digits only, so safe inside a pattern.
 typed:=regexp_match(lookup_reference,'^(?:[RT]-?)?(?:([0-9]{8})-)?0*([1-9][0-9]*)$');
 select * into r from public.reservations where
  (reference=lookup_reference
   or (typed is not null and reference ~ ('^[RT]-'||coalesce(typed[1]||'-','([0-9]{8}-)?')||typed[2]||'$')))
  and booking_source in('guest_online','staff_guest');
 if not found then return null;end if;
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
