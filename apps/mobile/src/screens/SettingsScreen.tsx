import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime } from '../lib/format';
import { includesText, usePaged } from '../lib/paging';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Chip, Chips, Empty, ErrorNote, Input, Pager, Screen, SearchBox, Sheet, Skeleton } from '../components/ui';
import { DataTable, type Column, type Sort } from '../components/DataTable';

type Tab = 'team' | 'restaurant' | 'history';

export default function SettingsScreen() {
  const { can } = useAuth();
  const tabs = [...(can('users.manage') ? [{ value: 'team' as Tab, label: 'Team' }] : []), ...(can('settings.manage') ? [{ value: 'restaurant' as Tab, label: 'Restaurant' }] : []), ...(can('audit.view') ? [{ value: 'history' as Tab, label: 'History' }] : [])];
  const [tab, setTab] = useState<Tab>(tabs[0]?.value ?? 'team');
  return (
    <Screen title="Settings" sub="Team, restaurant details and history. Printing, messages and reports are in the web app.">
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        {tabs.length === 0 ? <Card><Empty title="Nothing to manage here" /></Card> : (
          <>
            <Chips value={tab} onChange={setTab} options={tabs} />
            {tab === 'team' && <Team />}
            {tab === 'restaurant' && <Restaurant />}
            {tab === 'history' && <History />}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

/* ---------------- Team ---------------- */

interface UserRow { _id: string; username: string; name: string; roleKey: string; active: boolean; language: string }
interface RoleRow { key: string; name?: string; system?: boolean }

function Team() {
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<{ users: UserRow[] }>('/users').then((r) => r.users) });
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<{ roles: RoleRow[] }>('/roles').then((r) => r.roles) });
  const [edit, setEdit] = useState<UserRow | 'new' | null>(null);
  const roleName = (k: string) => roles.data?.find((r) => r.key === k)?.name ?? k;
  const columns: Column<UserRow>[] = [
    { key: 'name', header: 'Name', cell: (u) => <Text style={{ fontWeight: '700', color: C.ink }}>{u.name}</Text> },
    { key: 'username', header: 'Username', width: 160, cell: (u) => <Text style={{ color: C.soft }}>{u.username}</Text> },
    { key: 'role', header: 'Role', width: 160, cell: (u) => <Text style={{ color: C.ink }}>{roleName(u.roleKey)}</Text> },
    { key: 'status', header: 'Status', width: 120, cell: (u) => <Badge text={u.active ? 'Active' : 'Inactive'} tone={u.active ? 'ok' : 'bad'} /> },
    { key: 'actions', header: '', width: 100, align: 'right', cell: (u) => <Btn title="Edit" size="sm" variant="soft" onPress={() => setEdit(u)} /> },
  ];
  const card = (u: UserRow) => (
    <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', fontSize: 16, color: C.ink }}>{u.name}</Text><Text style={{ color: C.soft }}>{u.username} {'\u00b7'} {roleName(u.roleKey)}</Text></View>
      <Badge text={u.active ? 'Active' : 'Inactive'} tone={u.active ? 'ok' : 'bad'} />
      <Btn title="Edit" size="sm" variant="soft" onPress={() => setEdit(u)} />
    </View>
  );
  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}><Btn title="+ Add user" onPress={() => setEdit('new')} /></View>
      {users.error ? <ErrorNote error={users.error} /> : <DataTable columns={columns} rows={users.data ?? []} rowKey={(u) => u._id} renderCard={card} loading={users.isLoading} empty={<Card><Empty title="No users" /></Card>} />}
      {edit && <UserSheet user={edit === 'new' ? null : edit} roles={roles.data ?? []} onClose={() => setEdit(null)} />}
    </>
  );
}

function UserSheet({ user, roles, onClose }: { user: UserRow | null; roles: RoleRow[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(user?.name ?? '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [roleKey, setRoleKey] = useState(user?.roleKey ?? roles.find((r) => !r.system)?.key ?? '');
  const [active, setActive] = useState(user?.active ?? true);
  const [lang, setLang] = useState(user?.language ?? 'en');
  const save = useMutation({
    mutationFn: () => (user
      ? api(`/users/${user._id}`, { method: 'PUT', body: { name: name.trim(), roleKey, active, password: password || undefined } })
      : api('/users', { body: { username: username.trim(), name: name.trim(), password, roleKey, language: lang } })),
    onSuccess: () => { toast.ok(user ? 'Saved' : 'User added'); qc.invalidateQueries({ queryKey: ['users'] }); onClose(); },
    onError: (e) => toast.error(errText(e)),
  });
  const ok = name.trim().length > 0 && !!roleKey && (user ? password === '' || password.length >= 8 : username.trim().length >= 3 && password.length >= 8);
  return (
    <Sheet open onClose={onClose} title={user ? user.name : 'Add user'}>
      <Input label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
      {!user && <Input label="Username (letters and numbers)" value={username} onChangeText={setUsername} />}
      <Input label={user ? 'New password (leave empty to keep)' : 'Password (8+ characters)'} value={password} onChangeText={setPassword} secureTextEntry />
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Role</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{roles.map((r) => <Chip key={r.key} label={r.name ?? r.key} active={roleKey === r.key} onPress={() => setRoleKey(r.key)} />)}</View>
      {!user && (<><Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Language</Text><Chips value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ta', label: '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd' }]} /></>)}
      {user && <Chip label={active ? 'Active - can sign in' : 'Inactive - cannot sign in'} active={active} onPress={() => setActive(!active)} />}
      <ErrorNote error={save.error} />
      <Btn title={user ? 'Save' : 'Add user'} size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={!ok} />
      {user && <Text style={{ color: C.soft, fontSize: 12 }}>Changing the role, password or status signs this person out.</Text>}
    </Sheet>
  );
}

/* ---------------- Restaurant ---------------- */

function Restaurant() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['settings-full'], queryFn: () => api<{ settings: any }>('/settings').then((r) => r.settings) });
  const s = q.data;
  const [f, setF] = useState<Record<string, any> | null>(null);
  const v = f ?? (s ? { restaurantName: s.restaurantName, address: s.address, phone: s.phone, gstin: s.gstin, billFooter: s.billFooter, taxMode: s.taxMode, taxPct: String((s.taxBp ?? 0) / 100), discountsEnabled: s.discountsEnabled, parcelEnabled: s.parcelEnabled, useTables: !!s.useTables } : null);
  const set = (k: string, x: any) => setF({ ...(v as any), [k]: x });
  const save = useMutation({
    mutationFn: () => api('/settings', { method: 'PUT', body: { restaurantName: v!.restaurantName.trim(), address: v!.address, phone: v!.phone, gstin: v!.gstin, billFooter: v!.billFooter, taxMode: v!.taxMode, taxBp: Math.round(Number(v!.taxPct || 0) * 100), discountsEnabled: v!.discountsEnabled, parcelEnabled: v!.parcelEnabled, useTables: v!.useTables } }),
    onSuccess: () => { toast.ok('Saved'); setF(null); qc.invalidateQueries({ queryKey: ['settings'] }); qc.invalidateQueries({ queryKey: ['settings-full'] }); },
    onError: (e) => toast.error(errText(e)),
  });
  if (q.error) return <ErrorNote error={q.error} />;
  if (!v) return <Skeleton height={240} />;
  const toggle = (k: string, label: string) => <Chip label={`${v[k] ? '\u2713 ' : ''}${label}`} active={!!v[k]} onPress={() => set(k, !v[k])} />;
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <Input label="Restaurant name" value={v.restaurantName} onChangeText={(x) => set('restaurantName', x)} autoCapitalize="words" />
      <Input label="Address" value={v.address} onChangeText={(x) => set('address', x)} autoCapitalize="sentences" />
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <View style={{ flexGrow: 1, flexBasis: 160 }}><Input label="Phone" value={v.phone} onChangeText={(x) => set('phone', x)} keyboardType="phone-pad" /></View>
        <View style={{ flexGrow: 1, flexBasis: 160 }}><Input label="GSTIN" value={v.gstin} onChangeText={(x) => set('gstin', x)} autoCapitalize="characters" /></View>
      </View>
      <Input label="Bill footer" value={v.billFooter} onChangeText={(x) => set('billFooter', x)} autoCapitalize="sentences" />
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Tax</Text>
      <Chips value={v.taxMode} onChange={(x) => set('taxMode', x)} options={[{ value: 'NONE', label: 'No tax' }, { value: 'EXCLUSIVE', label: 'Added on top' }, { value: 'INCLUSIVE', label: 'Included in price' }]} />
      {v.taxMode !== 'NONE' && <Input label="Tax percent" value={v.taxPct} onChangeText={(x) => set('taxPct', x)} keyboardType="decimal-pad" />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{toggle('discountsEnabled', 'Discounts')}{toggle('parcelEnabled', 'Parcel orders')}{toggle('useTables', 'Table numbers')}</View>
      <ErrorNote error={save.error} />
      <Btn title="Save settings" size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={!f || v.restaurantName.trim().length < 1} />
    </Card>
  );
}

/* ---------------- History (audit log) ---------------- */

const detail = (l: any) => l.note ?? (l.after != null ? JSON.stringify(l.after) : '');
const area = (a: string) => String(a ?? '').split('.')[0];

function History() {
  const q = useQuery({ queryKey: ['audit'], queryFn: () => api<{ logs: any[] }>('/audit?limit=300') });
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('ALL');
  const [sort, setSort] = useState<Sort>({ key: 'at', dir: 'desc' });
  const groups = useMemo(() => Array.from(new Set((q.data?.logs ?? []).map((l) => area(l.action)).filter(Boolean))).sort(), [q.data]);
  const rows = useMemo(() => {
    const d = sort.dir === 'asc' ? 1 : -1;
    return (q.data?.logs ?? []).filter((l) => (group === 'ALL' || area(l.action) === group) && includesText([l.userName, l.action, detail(l)], search))
      .sort((a, b) => (sort.key === 'who' ? String(a.userName ?? '').localeCompare(String(b.userName ?? '')) : sort.key === 'action' ? String(a.action ?? '').localeCompare(String(b.action ?? '')) : new Date(a.at).getTime() - new Date(b.at).getTime()) * d);
  }, [q.data, search, group, sort]);
  const paged = usePaged(rows, 25);
  const columns: Column<any>[] = [
    { key: 'at', header: 'When', width: 150, sortable: true, cell: (l) => <Text style={{ color: C.soft }}>{fmtDateTime(l.at)}</Text> },
    { key: 'who', header: 'Who', width: 150, sortable: true, firstDir: 'asc', cell: (l) => <Text style={{ color: C.ink }}>{l.userName}</Text> },
    { key: 'action', header: 'What', width: 220, sortable: true, firstDir: 'asc', cell: (l) => <Text style={{ fontWeight: '600', color: C.ink }}>{l.action}</Text> },
    { key: 'details', header: 'Details', cell: (l) => <Text numberOfLines={2} style={{ color: C.soft, fontSize: 13 }}>{detail(l)}</Text> },
  ];
  const card = (l: any) => (
    <View style={{ padding: 14, gap: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '700', color: C.ink }}>{l.action}</Text><Text style={{ color: C.soft, fontSize: 12 }}>{fmtDateTime(l.at)}</Text></View>
      <Text style={{ color: C.ink }}>{l.userName}</Text>
      {detail(l) ? <Text style={{ color: C.soft, fontSize: 13 }}>{detail(l)}</Text> : null}
    </View>
  );
  return (
    <>
      <Card style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Person, action, details" /></View>
        <Chips scroll value={group} onChange={(v) => { setGroup(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'All areas' }, ...groups.map((g) => ({ value: g, label: g }))]} />
      </Card>
      {q.error ? <ErrorNote error={q.error} /> : (
        <DataTable columns={columns} rows={paged.slice} rowKey={(l) => l._id} sort={sort} onSort={(s) => { setSort(s); paged.resetPage(); }} renderCard={card} loading={q.isLoading}
          empty={<Card><Empty title="No history yet" hint="Every important change is recorded here." /></Card>}
          footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
      )}
    </>
  );
}
