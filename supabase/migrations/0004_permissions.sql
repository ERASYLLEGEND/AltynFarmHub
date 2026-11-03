-- AltynFarmHub - миграция 0004: права владельца команды ("босса").
-- Роль назначается при регистрации. Создавать группы, вести состав групп
-- и видеть базу работников может только роль "Фермер" (владелец команды).

-- ------------------------------------------------------------
-- 1. Группы создаёт только фермер
-- ------------------------------------------------------------
drop policy if exists groups_insert on public.groups;
create policy groups_insert on public.groups
  for insert with check (
    owner_id = auth.uid()
    and public.is_farmer()
  );

-- ------------------------------------------------------------
-- 2. Состав группы меняет только владелец группы.
--    Себя из группы убрать можно, добавить - нет.
-- ------------------------------------------------------------
drop policy if exists group_members_insert on public.group_members;
create policy group_members_insert on public.group_members
  for insert with check (public.is_group_owner(group_id));

drop policy if exists group_members_delete on public.group_members;
create policy group_members_delete on public.group_members
  for delete using (
    public.is_group_owner(group_id)
    or user_id = auth.uid()
  );

-- ------------------------------------------------------------
-- 3. Роль нельзя повысить самому себе.
--    Значение role в профиле должно совпадать с текущим.
-- ------------------------------------------------------------
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = public.current_user_role()
  );
