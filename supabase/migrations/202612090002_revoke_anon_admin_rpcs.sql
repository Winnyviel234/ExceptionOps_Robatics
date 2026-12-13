-- Remove direct anon grants inherited from the existing Supabase schema.
-- The original migrations revoke PUBLIC; explicit grants to anon survive that revoke.
begin;

revoke all on function public.current_exceptionops_role() from anon;
revoke all on function public.is_exceptionops_admin() from anon;
revoke all on function public.admin_update_profile_access(uuid, text, boolean) from anon;
revoke all on function public.admin_confirm_profile_access(uuid, text) from anon;
revoke all on function public.admin_edit_profile_access(uuid, text, boolean, text) from anon;

commit;
