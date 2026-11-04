import { supabase } from './supabase.js';
import { t, getLang } from './i18n.js';

// Все обращения к базе собраны здесь. RLS на стороне Supabase решает,
// какие строки доступны пользователю, поэтому запросы не дублируют фильтры доступа.

// ---------------- Профиль ----------------
export async function getProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id,name,role,is_admin,created_at,terms_accepted_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateProfile(userId, patch) {
  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select('id,name,role,is_admin,created_at,terms_accepted_at')
    .single();
  if (error) throw error;
  return data;
}

export async function listWorkers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id,name,role,is_admin,created_at')
    .order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

// ---------------- Группы ----------------
export async function listGroups() {
  const { data, error } = await supabase
    .from('groups')
    .select('id,name,owner_id,created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createGroup(name) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('groups')
    .insert({ name, owner_id: auth.user.id })
    .select('id,name,owner_id,created_at')
    .single();
  if (error) throw error;
  return data;
}

export async function renameGroup(id, name) {
  const { error } = await supabase.from('groups').update({ name }).eq('id', id);
  if (error) throw error;
}

export async function deleteGroup(id) {
  const { error } = await supabase.from('groups').delete().eq('id', id);
  if (error) throw error;
}

export async function listGroupMembers(groupId) {
  const { data, error } = await supabase
    .from('group_members')
    .select('user_id, created_at, profile:profiles!group_members_user_id_fkey(id,name,role,is_admin)')
    .eq('group_id', groupId);
  if (error) throw error;
  return data || [];
}

export async function addGroupMember(groupId, userId) {
  const { error } = await supabase.from('group_members').insert({ group_id: groupId, user_id: userId });
  if (error) throw error;
}

export async function removeGroupMember(groupId, userId) {
  const { error } = await supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId);
  if (error) throw error;
}

// ---------------- Задачи ----------------
const TASK_SELECT =
  'id,title,description,due_date,done,is_urgent,assignee_id,group_id,created_by,created_at,' +
  'assignee:profiles!tasks_assignee_id_fkey(id,name,role,is_admin),' +
  'group:groups!tasks_group_id_fkey(id,name)';

export async function listTasks({ date = null, onlyOpen = false, limit = 100 } = {}) {
  let query = supabase.from('tasks').select(TASK_SELECT).order('due_date', { ascending: true }).limit(limit);
  if (date) query = query.eq('due_date', date);
  if (onlyOpen) query = query.eq('done', false);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function listMyTasks({ date = null, limit = 100 } = {}) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) return [];
  let query = supabase
    .from('tasks')
    .select(TASK_SELECT)
    .eq('assignee_id', auth.user.id)
    .order('due_date', { ascending: true })
    .limit(limit);
  if (date) query = query.eq('due_date', date);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function createTask(payload) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('tasks')
    .insert({ ...payload, created_by: auth.user.id })
    .select(TASK_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function setTaskDone(id, done) {
  const { error } = await supabase.from('tasks').update({ done }).eq('id', id);
  if (error) throw error;
}

export async function deleteTask(id) {
  const { error } = await supabase.from('tasks').delete().eq('id', id);
  if (error) throw error;
}

// ---------------- Журнал ----------------
export async function listJournal({ from = null, to = null, limit = 100 } = {}) {
  let query = supabase
    .from('journal_entries')
    .select('id,author_id,role,type,value,text,created_at,author:profiles!journal_entries_author_id_fkey(id,name,role,is_admin)')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (from) query = query.gte('created_at', from);
  if (to) query = query.lte('created_at', to);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function createJournalEntry(payload) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('journal_entries')
    .insert({ ...payload, author_id: auth.user.id })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteJournalEntry(id) {
  const { error } = await supabase.from('journal_entries').delete().eq('id', id);
  if (error) throw error;
}

// ---------------- Чат ----------------
export async function listRooms() {
  const { data, error } = await supabase
    .from('rooms')
    .select('id,type,name,group_id, members:room_members(user_id, profile:profiles!room_members_user_id_fkey(id,name,role,is_admin))');
  if (error) throw error;
  return data || [];
}

export async function getOrCreateDm(otherUserId) {
  const { data, error } = await supabase.rpc('get_or_create_dm', { other_user: otherUserId });
  if (error) throw error;
  return data;
}

export async function listMessages(roomId, limit = 80) {
  const { data, error } = await supabase
    .from('messages')
    .select('id,room_id,author_id,text,created_at,author:profiles!messages_author_id_fkey(id,name,role,is_admin)')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function sendMessage(roomId, text) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('messages')
    .insert({ room_id: roomId, author_id: auth.user.id, text })
    .select('id,room_id,author_id,text,created_at')
    .single();
  if (error) throw error;
  return data;
}

// Realtime-подписка с автоматическим переходом на опрос при сбое.
export function subscribeToRoom(roomId, onInsert) {
  let channel = null;
  let pollTimer = null;
  let closed = false;

  const startPolling = () => {
    if (pollTimer || closed) return;
    pollTimer = setInterval(() => onInsert(null), 5000);
  };

  channel = supabase
    .channel(`room-${roomId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` }, (payload) => {
      onInsert(payload.new);
    })
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') startPolling();
    });

  return async () => {
    closed = true;
    if (pollTimer) clearInterval(pollTimer);
    if (channel) await supabase.removeChannel(channel);
  };
}

// ---------------- Уведомления ----------------
export async function listNotifications(limit = 30) {
  const { data, error } = await supabase
    .from('notifications')
    .select('id,user_id,text,key,data,read,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function markNotificationRead(id) {
  const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead() {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) return;
  const { error } = await supabase.from('notifications').update({ read: true }).eq('user_id', auth.user.id).eq('read', false);
  if (error) throw error;
}

export function subscribeToNotifications(userId, onChange) {
  const channel = supabase
    .channel(`notif-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => onChange())
    .subscribe();
  return async () => {
    await supabase.removeChannel(channel);
  };
}

// ---------------- ИИ-помощник: история чатов ----------------
export async function listAiChats() {
  const { data, error } = await supabase
    .from('ai_chats')
    .select('id,title,created_at,updated_at')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createAiChat(title) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('ai_chats')
    .insert({ owner_id: auth.user.id, title: title || t('ai.new_chat') })
    .select('id,title,created_at,updated_at')
    .single();
  if (error) throw error;
  return data;
}

export async function renameAiChat(id, title) {
  const { error } = await supabase.from('ai_chats').update({ title }).eq('id', id);
  if (error) throw error;
}

export async function deleteAiChat(id) {
  const { error } = await supabase.from('ai_chats').delete().eq('id', id);
  if (error) throw error;
}

export async function listAiMessages(chatId, limit = 100) {
  const { data, error } = await supabase
    .from('ai_messages')
    .select('id,chat_id,role,text,created_at')
    .eq('chat_id', chatId)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function saveAiMessage(chatId, role, text) {
  const { error } = await supabase.from('ai_messages').insert({ chat_id: chatId, role, text });
  if (error) throw error;
}

// ---------------- Edge Functions ----------------
export async function askAi(messages, lang = getLang()) {
  const { data, error } = await supabase.functions.invoke('gemini', { body: { messages, lang } });
  if (error) {
    // Supabase FunctionsHttpError хранит Response в error.context
    let detail = null;
    try {
      if (error.context && typeof error.context.json === 'function') {
        detail = await error.context.json();
      }
    } catch (_) {
      detail = null;
    }
    const err = new Error((detail && detail.error) || error.message || t('error.ai_call'));
    err.status = error.context && error.context.status;
    throw err;
  }
  if (data && data.error) {
    const err = new Error(data.error);
    err.status = data.status;
    throw err;
  }
  return data;
}

export async function deleteAccount() {
  const { data, error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    let detail = null;
    try {
      if (error.context && typeof error.context.json === 'function') detail = await error.context.json();
    } catch (_) {
      detail = null;
    }
    throw new Error((detail && detail.error) || error.message || t('error.account_delete'));
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

// Удаление чужого аккаунта доступно только администратору.
export async function adminDeleteUser(userId) {
  const { data, error } = await supabase.functions.invoke('delete-account', {
    method: 'POST',
    body: { userId },
  });
  if (error) {
    let detail = null;
    try {
      if (error.context && typeof error.context.json === 'function') detail = await error.context.json();
    } catch (_) {
      detail = null;
    }
    throw new Error((detail && detail.error) || error.message || t('error.account_delete'));
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

// ---------------- Команда ----------------
export async function getMyTeamId() {
  const { data, error } = await supabase.rpc('my_team');
  if (error) throw error;
  return data;
}

// ---------------- Границы полей ----------------
const FIELD_SELECT =
  'id,team_id,name,crop,color,area_ha,geometry,created_by,created_at,updated_at,' +
  'author:profiles!fields_created_by_fkey(id,name)';

export async function listFields() {
  const { data, error } = await supabase
    .from('fields')
    .select(FIELD_SELECT)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createField(payload) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('fields')
    .insert({ ...payload, created_by: auth.user.id })
    .select(FIELD_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function updateField(id, patch) {
  const { data, error } = await supabase
    .from('fields')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select(FIELD_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function deleteField(id) {
  const { error } = await supabase.from('fields').delete().eq('id', id);
  if (error) throw error;
}

// ---------------- Метки на карте ----------------
const MARK_SELECT =
  'id,team_id,field_id,type,severity,note,photo_path,lat,lng,status,created_by,created_at,resolved_at,' +
  'author:profiles!field_marks_created_by_fkey(id,name),' +
  'field:fields!field_marks_field_id_fkey(id,name)';

export async function listMarks(limit = 200) {
  const { data, error } = await supabase
    .from('field_marks')
    .select(MARK_SELECT)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function createMark(payload) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('field_marks')
    .insert({ ...payload, created_by: auth.user.id })
    .select(MARK_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function updateMark(id, patch) {
  const { data, error } = await supabase.from('field_marks').update(patch).eq('id', id).select(MARK_SELECT).single();
  if (error) throw error;
  return data;
}

export async function deleteMark(id) {
  const { error } = await supabase.from('field_marks').delete().eq('id', id);
  if (error) throw error;
}

// ---------------- График полива ----------------
const IRRIGATION_SELECT =
  'id,team_id,field_id,planned_at,planned_liters,method,assignee_id,status,actual_liters,done_at,created_by,created_at,' +
  'assignee:profiles!irrigation_plans_assignee_id_fkey(id,name,role,is_admin),' +
  'field:fields!irrigation_plans_field_id_fkey(id,name,crop,color)';

export async function listIrrigation({ limit = 300 } = {}) {
  const { data, error } = await supabase
    .from('irrigation_plans')
    .select(IRRIGATION_SELECT)
    .order('planned_at', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function createIrrigationPlan(payload) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('irrigation_plans')
    .insert({ ...payload, created_by: auth.user.id })
    .select(IRRIGATION_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function completeIrrigation(id, actualLiters) {
  const { error } = await supabase
    .from('irrigation_plans')
    .update({ status: 'done', actual_liters: actualLiters, done_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function updateIrrigationPlan(id, patch) {
  const { data, error } = await supabase.from('irrigation_plans').update(patch).eq('id', id).select(IRRIGATION_SELECT).single();
  if (error) throw error;
  return data;
}

export async function deleteIrrigationPlan(id) {
  const { error } = await supabase.from('irrigation_plans').delete().eq('id', id);
  if (error) throw error;
}

// ---------------- Документы ----------------
const DOCUMENT_SELECT =
  'id,team_id,name,category,expires_at,field_id,file_path,file_size,mime_type,uploaded_by,created_at,' +
  'uploader:profiles!documents_uploaded_by_fkey(id,name),' +
  'field:fields!documents_field_id_fkey(id,name)';

export async function listDocuments({ limit = 300 } = {}) {
  const { data, error } = await supabase
    .from('documents')
    .select(DOCUMENT_SELECT)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function createDocument(payload) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth || !auth.user) throw new Error(t('error.no_session'));
  const { data, error } = await supabase
    .from('documents')
    .insert({ ...payload, uploaded_by: auth.user.id })
    .select(DOCUMENT_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function deleteDocument(id) {
  const { error } = await supabase.from('documents').delete().eq('id', id);
  if (error) throw error;
}

// Напоминания о сроках документов (идемпотентно на стороне базы).
export async function checkDocumentExpiry() {
  const { error } = await supabase.rpc('check_document_expiry');
  if (error) throw error;
}
