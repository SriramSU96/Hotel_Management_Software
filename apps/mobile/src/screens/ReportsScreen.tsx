import { useMemo, useState } from 'react';
import { Platform, ScrollView, Share, Text, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, apiText, qs } from '../lib/api';
import { fmtDateTime, inr } from '../lib/format';
import { includesText, usePaged } from '../lib/paging';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Btn, Card, Chips, Empty, ErrorNote, Pager, Screen, SearchBox, Skeleton } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';

type Range = 'today' | 'yesterday' | '7d' | '30d';
type Tab = 'summary' | 'items' | 'verified';
const KINDS: { kind: string; label: string }[] = [
  { kind: 'sales', label: 'Sales (bills)' }, { kind: 'products', label: 'Items sold' }, { kind: 'payments', label: 'Payments' },
  { kind: 'expenses', label: 'Expenses' }, { kind: 'stock', label: 'Stock movements' }, { kind: 'verified', label: 'Verified bills' },
];
const dur = (s: number | null) => (s == null ? '\u2013' : s < 90 ? `${s} sec` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

/** Saves a CSV in the browser, or opens the share sheet on a phone / tablet (WhatsApp, email, Drive...). */
async function deliverCsv(name: string, text: string) {
  if (Platform.OS === 'web') {
    const g = globalThis as any;
    const url = g.URL.createObjectURL(new g.Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = g.document.createElement('a');
    a.href = url; a.download = name; a.click();
    g.URL.revokeObjectURL(url);
    return;
  }
  await Share.share({ title: name, message: text });
}

export default function ReportsScreen() {
  const [range, setRange] = useState<Range>('today');
  const [tab, setTab] = useState<Tab>('summary');
  const sum = useQuery({ queryKey: ['summary', range], queryFn: () => api<any>(`/reports/summary?${qs({ range })}`) });
  const d = sum.data;
  const exp = useMutation({
    mutationFn: async (kind: string) => deliverCsv(`ammas-${kind}-${range}.csv`, await apiText(`/reports/export/${kind}.csv?${qs({ range })}`)),
    onError: (e) => toast.error(errText(e)),
  });

  return (
    <Screen title="Reports" sub={d?.range?.label}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Chips<Range> scroll value={range} onChange={setRange} options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }]} />
        <Chips<Tab> value={tab} onChange={setTab} options={[{ value: 'summary', label: 'Summary' }, { value: 'items', label: 'Items sold' }, { value: 'verified', label: 'Verified bills' }]} />

        {tab === 'summary' && (sum.error ? <ErrorNote error={sum.error} /> : !d ? <Skeleton height={200} /> : <Summary d={d} />)}
        {tab === 'items' && (sum.error ? <ErrorNote error={sum.error} /> : !d ? <Skeleton height={200} /> : <Items rows={d.topByQty ?? []} />)}
        {tab === 'verified' && <Verified range={range} />}

        <Card style={{ padding: 16, gap: 10 }}>
          <Text style={{ fontWeight: '700', fontSize: 16, color: C.ink }}>Export to a spreadsheet (CSV)</Text>
          <Text style={{ color: C.soft }}>For {d?.range?.label ?? 'the selected days'}. On a phone or tablet this opens the share sheet.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {KINDS.map((k) => <Btn key={k.kind} title={k.label} size="sm" variant="soft" onPress={() => exp.mutate(k.kind)} disabled={exp.isPending} />)}
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

function Summary({ d }: { d: any }) {
  const c = d.current ?? {};
  const rows: [string, string][] = [
    ['Orders', String(c.orders ?? 0)], ['Net sales', inr(c.netPaise ?? 0)], ['Average bill', inr(c.avgOrderPaise ?? 0)],
    ['Cash received', inr(c.cashPaise ?? 0)], ['UPI received', inr(c.upiPaise ?? 0)], ['Unpaid (open)', inr(c.pendingPaise ?? 0)],
    ['Expenses', inr(c.expensesPaise ?? 0)], ['Cancelled orders', String(c.cancelled ?? 0)],
  ];
  const daily: { date: string; salesPaise: number }[] = d.daily ?? [];
  const max = Math.max(1, ...daily.map((x) => x.salesPaise));
  return (
    <>
      <Card>
        {rows.map(([k, v], i) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 13, borderTopWidth: i === 0 ? 0 : 1, borderColor: C.line }}>
            <Text style={{ color: C.soft, fontSize: 15 }}>{k}</Text><Text style={{ color: C.ink, fontSize: 15, fontWeight: '700' }}>{v}</Text>
          </View>
        ))}
      </Card>
      {daily.length > 0 && (
        <Card style={{ padding: 16, gap: 10 }}>
          <Text style={{ fontWeight: '700', fontSize: 15, color: C.ink }}>Sales by day (last 7 days)</Text>
          {daily.map((x) => (
            <View key={x.date}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}><Text style={{ color: C.ink }}>{x.date}</Text><Text style={{ fontWeight: '700', color: C.ink }}>{inr(x.salesPaise, { short: true })}</Text></View>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: '#ece9df', overflow: 'hidden' }}><View style={{ width: `${Math.round((x.salesPaise / max) * 100)}%` as `${number}%`, height: 8, borderRadius: 4, backgroundColor: C.forest }} /></View>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

function Items({ rows }: { rows: { name: string; category?: string; qty: number; salesPaise: number }[] }) {
  const [search, setSearch] = useState('');
  const list = useMemo(() => rows.filter((r) => includesText([r.name, r.category], search)), [rows, search]);
  const paged = usePaged(list, 10);
  const columns: Column<(typeof rows)[number]>[] = [
    { key: 'name', header: 'Item', cell: (r) => <Text style={{ fontWeight: '700', color: C.ink }}>{r.name}</Text> },
    { key: 'category', header: 'Category', width: 160, cell: (r) => <Text style={{ color: C.soft }}>{r.category ?? '\u2013'}</Text> },
    { key: 'qty', header: 'Sold', width: 90, align: 'right', cell: (r) => <Text style={{ fontWeight: '700', color: C.ink }}>{r.qty}</Text> },
    { key: 'sales', header: 'Sales', width: 130, align: 'right', cell: (r) => <Text style={{ color: C.ink }}>{inr(r.salesPaise, { short: true })}</Text> },
  ];
  const card = (r: (typeof rows)[number]) => (
    <View style={{ padding: 14, flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
      <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }}>{r.name}</Text><Text style={{ color: C.soft }}>{r.category ?? ''}</Text></View>
      <View style={{ alignItems: 'flex-end' }}><Text style={{ fontWeight: '800', color: C.ink }}>{r.qty} sold</Text><Text style={{ color: C.soft }}>{inr(r.salesPaise, { short: true })}</Text></View>
    </View>
  );
  return (
    <>
      <Card style={{ padding: 12 }}><View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Item or category" /></View></Card>
      <DataTable columns={columns} rows={paged.slice} rowKey={(r) => r.name} renderCard={card} empty={<Card><Empty title="No sales in this period" /></Card>}
        footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
    </>
  );
}

function Verified({ range }: { range: Range }) {
  const q = useQuery({ queryKey: ['verified-report', range], queryFn: () => api<any>(`/reports/verified?${qs({ range })}`) });
  const [search, setSearch] = useState('');
  const rows: any[] = useMemo(() => (q.data?.rows ?? []).filter((r: any) => includesText([r.billNo, r.verifiedByName, r.sentByName, ...(r.items ?? []).map((i: any) => i.name)], search)), [q.data, search]);
  const paged = usePaged(rows, 10);
  const items = (r: any) => (r.items ?? []).map((i: any) => `${i.qty} \u00d7 ${i.name}`).join(', ');
  const s = q.data?.summary;
  const columns: Column<any>[] = [
    { key: 'bill', header: 'Bill no', width: 160, cell: (r) => <Text style={{ fontWeight: '700', color: C.ink }}>{r.billNo}</Text> },
    { key: 'items', header: 'Items', cell: (r) => <Text numberOfLines={1} style={{ color: C.soft }}>{items(r)}</Text> },
    { key: 'by', header: 'Verified by', width: 130, cell: (r) => <Text style={{ color: C.ink }}>{r.verifiedByName ?? '\u2013'}</Text> },
    { key: 'at', header: 'Verified at', width: 150, cell: (r) => <Text style={{ color: C.soft }}>{fmtDateTime(r.verifiedAt)}</Text> },
    { key: 'took', header: 'Took', width: 90, cell: (r) => <Text style={{ color: C.soft }}>{dur(r.secondsToVerify)}</Text> },
    { key: 'total', header: 'Total', width: 110, align: 'right', cell: (r) => <Text style={{ fontWeight: '700', color: C.ink }}>{inr(r.totalPaise, { short: true })}</Text> },
  ];
  const card = (r: any) => (
    <View style={{ padding: 14, gap: 3 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '700', color: C.ink }}>{r.billNo}</Text><Text style={{ fontWeight: '800', color: C.ink }}>{inr(r.totalPaise, { short: true })}</Text></View>
      <Text style={{ color: C.soft }}>{items(r)}</Text>
      <Text style={{ color: C.soft, fontSize: 12 }}>Verified {fmtDateTime(r.verifiedAt)} by {r.verifiedByName ?? '-'} {'\u00b7'} took {dur(r.secondsToVerify)}</Text>
    </View>
  );
  if (q.error) return <ErrorNote error={q.error} />;
  return (
    <>
      {s && <Card style={{ padding: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
        <View><Text style={{ color: C.soft }}>Verified</Text><Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{s.count}</Text></View>
        <View><Text style={{ color: C.soft }}>Value</Text><Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{inr(s.totalPaise, { short: true })}</Text></View>
        <View><Text style={{ color: C.soft }}>Sent, not verified</Text><Text style={{ fontSize: 22, fontWeight: '800', color: s.sentNotVerified ? C.bad : C.ink }}>{s.sentNotVerified}</Text></View>
        <View><Text style={{ color: C.soft }}>Average time</Text><Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{dur(s.avgSecondsToVerify)}</Text></View>
      </Card>}
      <Card style={{ padding: 12 }}><View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Bill, item, person" /></View></Card>
      <DataTable columns={columns} rows={paged.slice} rowKey={(r) => r.id} renderCard={card} loading={q.isLoading} empty={<Card><Empty title="No verified digital bills in this period." /></Card>}
        footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
    </>
  );
}
