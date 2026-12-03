import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dayStr, fmtDateTime, inr, toPaise } from '../lib/format';
import { includesText, usePaged } from '../lib/paging';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Chip, Chips, Empty, ErrorNote, Input, Pager, Screen, SearchBox, Sheet, Skeleton } from '../components/ui';
import { DataTable, type Column, type Sort } from '../components/DataTable';

const CATS = ['Groceries', 'Vegetables', 'Gas', 'Salary', 'Rent', 'Electricity', 'Repairs', 'Transport', 'Other'];
const METHODS = ['CASH', 'UPI', 'BANK', 'OTHER'];
type Range = 'today' | 'yesterday' | '7d' | '30d';

export default function MoneyScreen() {
  const { can } = useAuth();
  const showDrawer = can('cash.manage');
  const showExp = can('expenses.manage');
  const [tab, setTab] = useState<'drawer' | 'expenses'>(showDrawer ? 'drawer' : 'expenses');
  const tabs = [...(showDrawer ? [{ value: 'drawer' as const, label: 'Cash drawer' }] : []), ...(showExp ? [{ value: 'expenses' as const, label: 'Expenses' }] : [])];
  return (
    <Screen title="Money" sub="Cash drawer and expenses">
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        {tabs.length > 1 && <Chips value={tab} onChange={setTab} options={tabs} />}
        {tab === 'drawer' && showDrawer && <Drawer />}
        {tab === 'expenses' && showExp && <Expenses />}
      </ScrollView>
    </Screen>
  );
}

function Drawer() {
  const qc = useQueryClient();
  const cur = useQuery({ queryKey: ['cash-current'], queryFn: () => api<{ session: any; cashSalesPaise?: number; cashRefundsPaise?: number; expectedPaise?: number }>('/cash-sessions/current'), refetchInterval: 20_000 });
  const hist = useQuery({ queryKey: ['cash-sessions'], queryFn: () => api<{ sessions: any[] }>('/cash-sessions') });
  const [opening, setOpening] = useState('');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const s = cur.data?.session;
  const refresh = () => { qc.invalidateQueries({ queryKey: ['cash-current'] }); qc.invalidateQueries({ queryKey: ['cash-sessions'] }); };

  const open = useMutation({
    mutationFn: () => api('/cash-sessions', { body: { openingPaise: toPaise(opening || '0') } }),
    onSuccess: () => { toast.ok('Drawer opened'); setOpening(''); refresh(); }, onError: (e) => toast.error(errText(e)),
  });
  const close = useMutation({
    mutationFn: () => api(`/cash-sessions/${s._id}/close`, { body: { countedPaise: toPaise(counted), note: note.trim() || undefined } }),
    onSuccess: () => { toast.ok('Drawer closed'); setCounted(''); setNote(''); refresh(); }, onError: (e) => toast.error(errText(e)),
  });
  const diff = s && counted !== '' ? toPaise(counted) - (cur.data?.expectedPaise ?? 0) : null;
  const mismatch = diff !== null && diff !== 0;

  const columns: Column<any>[] = [
    { key: 'opened', header: 'Opened', width: 150, cell: (x) => <Text style={{ color: C.soft }}>{fmtDateTime(x.openedAt)}</Text> },
    { key: 'by', header: 'By', width: 130, cell: (x) => <Text style={{ color: C.ink }}>{x.openedByName}</Text> },
    { key: 'status', header: 'Status', width: 110, cell: (x) => <Badge text={x.status.toLowerCase()} tone={x.status === 'OPEN' ? 'ok' : 'info'} /> },
    { key: 'exp', header: 'Expected', width: 120, align: 'right', cell: (x) => <Text style={{ color: C.ink }}>{x.expectedPaise != null ? inr(x.expectedPaise, { short: true }) : '\u2013'}</Text> },
    { key: 'cnt', header: 'Counted', width: 120, align: 'right', cell: (x) => <Text style={{ color: C.ink }}>{x.countedPaise != null ? inr(x.countedPaise, { short: true }) : '\u2013'}</Text> },
    { key: 'diff', header: 'Difference', align: 'right', cell: (x) => <Text style={{ fontWeight: '700', color: !x.differencePaise ? C.ink : x.differencePaise < 0 ? C.bad : C.forest }}>{x.differencePaise != null ? inr(x.differencePaise, { short: true }) : '\u2013'}</Text> },
  ];
  const card = (x: any) => (
    <View style={{ padding: 14, gap: 3 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '700', color: C.ink }}>{fmtDateTime(x.openedAt)}</Text><Badge text={x.status.toLowerCase()} tone={x.status === 'OPEN' ? 'ok' : 'info'} /></View>
      <Text style={{ color: C.soft }}>{x.openedByName} {'\u00b7'} expected {x.expectedPaise != null ? inr(x.expectedPaise, { short: true }) : '\u2013'} {'\u00b7'} counted {x.countedPaise != null ? inr(x.countedPaise, { short: true }) : '\u2013'}</Text>
    </View>
  );

  return (
    <>
      {cur.error ? <ErrorNote error={cur.error} /> : cur.isLoading ? <Skeleton height={200} /> : !s ? (
        <Card style={{ padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>No cash drawer is open</Text>
          <Text style={{ color: C.soft }}>Open the drawer with the cash you start the day with. Cash payments are counted against it.</Text>
          <Input label={'Opening cash (\u20b9)'} keyboardType="decimal-pad" value={opening} onChangeText={setOpening} placeholder="0" style={{ fontSize: 20, minHeight: 52 }} />
          <Btn title="Open drawer" size="lg" onPress={() => open.mutate()} busy={open.isPending} />
        </Card>
      ) : (
        <Card style={{ padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>Cash drawer</Text><Badge text={`Open since ${fmtDateTime(s.openedAt)}`} tone="ok" /></View>
          <Line k="Opening cash" v={inr(s.openingPaise)} /><Line k="Cash sales" v={inr(cur.data?.cashSalesPaise ?? 0)} /><Line k="Cash refunds" v={`\u2212${inr(cur.data?.cashRefundsPaise ?? 0)}`} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', borderTopWidth: 1, borderColor: C.line, paddingTop: 10 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>Expected in drawer</Text><Text style={{ fontSize: 28, fontWeight: '800', color: C.forest }}>{inr(cur.data?.expectedPaise ?? 0)}</Text>
          </View>
          <Input label={'Counted cash (\u20b9)'} keyboardType="decimal-pad" value={counted} onChangeText={setCounted} style={{ fontSize: 20, minHeight: 52 }} />
          {diff !== null && (mismatch
            ? <View style={{ backgroundColor: diff < 0 ? C.badSoft : C.goldSoft, borderRadius: 10, padding: 10 }}><Text style={{ fontWeight: '600', color: diff < 0 ? C.bad : '#8a5a0b' }}>{diff < 0 ? 'Short by' : 'Extra'} {inr(Math.abs(diff))} - please write a reason</Text></View>
            : <View style={{ backgroundColor: C.forestSoft, borderRadius: 10, padding: 10 }}><Text style={{ fontWeight: '600', color: C.forest }}>Matches exactly</Text></View>)}
          {mismatch && <Input label="Reason" value={note} onChangeText={setNote} autoCapitalize="sentences" />}
          <ErrorNote error={close.error} />
          <Btn title="Close drawer" size="lg" onPress={() => close.mutate()} busy={close.isPending} disabled={counted === '' || (mismatch && note.trim().length < 2)} />
        </Card>
      )}
      <Text style={{ fontWeight: '700', color: C.ink, fontSize: 16, marginTop: 4 }}>Earlier drawers</Text>
      {hist.error ? <ErrorNote error={hist.error} /> : (
        <DataTable columns={columns} rows={(hist.data?.sessions ?? []).slice(0, 10)} rowKey={(x) => x._id} renderCard={card} loading={hist.isLoading} empty={<Card><Empty title="No drawers yet" /></Card>} />
      )}
    </>
  );
}

const Line = ({ k, v }: { k: string; v: string }) => <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.soft }}>{k}</Text><Text style={{ color: C.ink }}>{v}</Text></View>;

function Expenses() {
  const qc = useQueryClient();
  const [range, setRange] = useState<Range>('today');
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('ALL');
  const [sort, setSort] = useState<Sort>({ key: 'date', dir: 'desc' });
  const [adding, setAdding] = useState(false);
  const [del, setDel] = useState<any>(null);
  const q = useQuery({ queryKey: ['expenses', range], queryFn: () => api<{ expenses: any[]; totalPaise: number }>(`/expenses?${qs({ range })}`) });
  const rows = useMemo(() => {
    const d = sort.dir === 'asc' ? 1 : -1;
    return (q.data?.expenses ?? []).filter((e) => (cat === 'ALL' || e.category === cat) && includesText([e.category, e.vendor, e.note, e.createdByName], search))
      .sort((a, b) => (sort.key === 'amount' ? a.amountPaise - b.amountPaise : String(a.date).localeCompare(String(b.date))) * d);
  }, [q.data, search, cat, sort]);
  const paged = usePaged(rows, 10);
  const dirty = !!search || cat !== 'ALL';
  const reset = () => { setSearch(''); setCat('ALL'); paged.resetPage(); };
  const remove = useMutation({
    mutationFn: () => api(`/expenses/${del._id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.ok('Expense removed'); setDel(null); qc.invalidateQueries({ queryKey: ['expenses'] }); qc.invalidateQueries({ queryKey: ['summary'] }); }, onError: (e) => toast.error(errText(e)),
  });

  const columns: Column<any>[] = [
    { key: 'date', header: 'Date', width: 110, sortable: true, cell: (e) => <Text style={{ color: C.soft }}>{String(e.date).slice(0, 10)}</Text> },
    { key: 'category', header: 'Category', width: 140, cell: (e) => <Text style={{ fontWeight: '600', color: C.ink }}>{e.category}</Text> },
    { key: 'vendor', header: 'Vendor', width: 150, cell: (e) => <Text numberOfLines={1} style={{ color: C.ink }}>{e.vendor || '\u2013'}</Text> },
    { key: 'method', header: 'Paid by', width: 90, cell: (e) => <Text style={{ color: C.ink }}>{e.method}</Text> },
    { key: 'note', header: 'Note', cell: (e) => <Text numberOfLines={1} style={{ color: C.soft }}>{e.note || '\u2013'}</Text> },
    { key: 'by', header: 'Added by', width: 110, cell: (e) => <Text style={{ color: C.soft }}>{e.createdByName}</Text> },
    { key: 'amount', header: 'Amount', width: 110, align: 'right', sortable: true, cell: (e) => <Text style={{ fontWeight: '700', fontSize: 15, color: C.ink }}>{inr(e.amountPaise, { short: true })}</Text> },
    { key: 'actions', header: '', width: 90, align: 'right', cell: (e) => <Btn title="Delete" size="sm" variant="ghost" onPress={() => setDel(e)} /> },
  ];
  const card = (e: any) => (
    <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }}>{e.category}{e.vendor ? ` \u00b7 ${e.vendor}` : ''}</Text><Text style={{ color: C.soft }}>{String(e.date).slice(0, 10)} {'\u00b7'} {e.method} {'\u00b7'} {e.createdByName}{e.note ? ` \u00b7 ${e.note}` : ''}</Text></View>
      <Text style={{ fontWeight: '800', fontSize: 17, color: C.ink }}>{inr(e.amountPaise, { short: true })}</Text>
      <Btn title="Delete" size="sm" variant="ghost" onPress={() => setDel(e)} />
    </View>
  );

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Text style={{ color: C.soft }}>Total <Text style={{ fontSize: 22, fontWeight: '800', color: C.bad }}>{inr(q.data?.totalPaise ?? 0, { short: true })}</Text></Text>
        <Btn title="+ Add expense" onPress={() => setAdding(true)} />
      </View>
      <Card style={{ padding: 12, gap: 10 }}>
        <Chips<Range> scroll value={range} onChange={(v) => { setRange(v); paged.resetPage(); }} options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }]} />
        <View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Category, vendor, note" /></View>
        <Chips scroll value={cat} onChange={(v) => { setCat(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'All' }, ...CATS.map((c) => ({ value: c, label: c }))]} />
      </Card>
      {q.error ? <ErrorNote error={q.error} /> : (
        <DataTable columns={columns} rows={paged.slice} rowKey={(e) => e._id} sort={sort} onSort={(s) => { setSort(s); paged.resetPage(); }} renderCard={card} loading={q.isLoading}
          empty={<Card><Empty title={dirty ? 'No expenses match' : 'No expenses in this period'} hint={dirty ? undefined : 'Record gas, salary, rent and other spending so the owner sees the real picture.'} />{dirty ? <View style={{ alignItems: 'center', paddingBottom: 16 }}><Btn title="Reset filters" variant="soft" onPress={reset} /></View> : null}</Card>}
          footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
      )}
      {adding && <AddExpense onClose={() => setAdding(false)} />}
      <Sheet open={!!del} onClose={() => setDel(null)} title="Remove this expense?">
        <Text style={{ color: C.soft }}>{del?.category} {'\u00b7'} {del ? inr(del.amountPaise) : ''}. It stays in the history log.</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}><Btn title="Keep" variant="ghost" style={{ flex: 1 }} onPress={() => setDel(null)} /><Btn title="Remove" variant="danger" style={{ flex: 1 }} onPress={() => remove.mutate()} busy={remove.isPending} /></View>
      </Sheet>
    </>
  );
}

function AddExpense({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [category, setCategory] = useState('Groceries');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [vendor, setVendor] = useState('');
  const [note, setNote] = useState('');
  const date = dayStr(0);
  const save = useMutation({
    mutationFn: () => api('/expenses', { body: { category, amountPaise: toPaise(amount), date, method, vendor: vendor.trim() || undefined, note: note.trim() || undefined } }),
    onSuccess: () => { toast.ok('Expense saved'); qc.invalidateQueries({ queryKey: ['expenses'] }); qc.invalidateQueries({ queryKey: ['summary'] }); onClose(); },
    onError: (e) => toast.error(errText(e)),
  });
  const ok = Number(amount) > 0;
  return (
    <Sheet open onClose={onClose} title="Add expense">
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Category</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{CATS.map((c) => <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />)}</View>
      <Input label={'Amount (\u20b9)'} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} style={{ fontSize: 24, fontWeight: '700', minHeight: 56 }} />
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Paid by</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>{METHODS.map((m) => <Chip key={m} label={m.charAt(0) + m.slice(1).toLowerCase()} active={method === m} onPress={() => setMethod(m)} />)}</View>
      <Input label="Vendor (optional)" value={vendor} onChangeText={setVendor} autoCapitalize="words" />
      <Input label="Note (optional)" value={note} onChangeText={setNote} autoCapitalize="sentences" />
      <ErrorNote error={save.error} />
      <Btn title="Save expense" size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={!ok} />
    </Sheet>
  );
}
