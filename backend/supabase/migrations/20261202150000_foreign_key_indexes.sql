-- One index per foreign key that had none (Supabase lint 0001). Deleting a staff profile, menu item,
-- section, extra, room, order or booking then finds the rows that point at it without scanning the table.
-- room_allocation_idx stays: the overlap index is partial, so it is the only one covering room_bookings.room_id.
create index if not exists payments_recorded_by_idx on public.payments(recorded_by);
create index if not exists payments_refunded_by_idx on public.payments(refunded_by);
create index if not exists payments_verified_by_idx on public.payments(verified_by);
create index if not exists menu_items_section_idx on public.menu_items(section);
create index if not exists orders_paid_by_idx on public.orders(paid_by);
create index if not exists orders_room_id_idx on public.orders(room_id);
create index if not exists order_items_menu_item_id_idx on public.order_items(menu_item_id);
create index if not exists notifications_order_id_idx on public.notifications(order_id);
create index if not exists notifications_reservation_id_idx on public.notifications(reservation_id);
create index if not exists resource_blocks_created_by_idx on public.resource_blocks(created_by);
create index if not exists refunds_created_by_idx on public.refunds(created_by);
create index if not exists reservation_extras_extra_id_idx on public.reservation_extras(extra_id);
