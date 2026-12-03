import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime } from '../lib/format';
import { includesText, usePaged } from '../lib/paging';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Chips, Empty, ErrorNote, Pager, Screen, SearchBox } from '../components/ui';
import { DataTable, type Column, type Sort } from '../components/DataTable';

interface Row { _id: string; rating?: number; tableLabel?: string; notes?: string; name?: string; phone?: string; email?: string; profession?: string; consentMarketing?: boolean; createdAt: string }

const Stars = ({ n }: { n: number }) => (
  <Text accessibilityLabel={`${n} of 5 stars`} style={{ fontSize: 17, letterSpacing: 2 }}><Text style={{ color: C.gold }}>{'\u2605'.repeat(n)}</Text><Text style={{ color: '#e0ddd2' }}>{'\u2605'.repeat(5 - n)}</Text></Text>
);
const who = (f: Row) => [f.name, f.profession, f.phone, f.email].filter(Boolean).join(' \u00b7 ');

export default function CustomersScreen() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['feedback'], queryFn: () => api<{ feedback: Row[]; averageRating: number | null }>('/customers/feedback') });
  const del = useMutation({ mutationFn: (id: string) => api(`/customers/feedback/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['feedback'] }), onError: (e) => toast.error(errText(e)) });
  const [search, setSearch] = useState('');
  const [rating, setRating] = useState('ALL');
  const [msg, setMsg] = useState('ALL');
  const [sort, setSort] = useState<Sort>({ key: 'createdAt', dir: 'desc' });
  const rows = useMemo(() => {
    const d = sort.dir === 'asc' ? 1 : -1;
    return (q.data?.feedback ?? [])
      .filter((f) => (rating === 'ALL' || (rating === 'LOW' ? (f.rating ?? 0) <= 2 : f.rating === Number(rating))) && (msg === 'ALL' || !!f.consentMarketing) && includesText([f.notes, f.name, f.phone, f.email, f.profession, f.tableLabel], search))
      .sort((a, b) => (sort.key === 'rating' ? (a.rating ?? 0) - (b.rating ?? 0) : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * d);
  }, [q.data, search, rating, msg, sort]);
  const paged = usePaged(rows, 10);
  const dirty = !!search || rating !== 'ALL' || msg !== 'ALL';
  const reset = () => { setSearch(''); setRating('ALL'); setMsg('ALL'); paged.resetPage(); };
  const canDelete = can('settings.manage');
  const total = q.data?.feedback.length ?? 0;
  const delBtn = (f: Row) => (canDelete ? <Btn title="Delete" size="sm" variant="ghost" onPress={() => del.mutate(f._id)} /> : null);

  const columns: Column<Row>[] = [
    { key: 'createdAt', header: 'Date & time', width: 150, sortable: true, cell: (f) => <Text style={{ color: C.soft }}>{fmtDateTime(f.createdAt)}</Text> },
    { key: 'table', header: 'Table', width: 70, cell: (f) => <Text style={{ fontWeight: '600', color: C.ink }}>{f.tableLabel ?? '\u2013'}</Text> },
    { key: 'rating', header: 'Rating', width: 120, sortable: true, cell: (f) => <Stars n={f.rating ?? 0} /> },
    { key: 'notes', header: 'Notes', cell: (f) => <Text numberOfLines={2} style={{ color: C.ink }}>{f.notes || '\u2013'}</Text> },
    { key: 'who', header: 'Customer', width: 230, cell: (f) => <Text numberOfLines={2} style={{ color: C.soft, fontSize: 13 }}>{who(f) || '\u2013'}</Text> },
    { key: 'consent', header: 'Message', width: 120, cell: (f) => (f.consentMarketing ? <Badge text="OK to message" tone="ok" /> : <Text style={{ color: C.soft }}>{'\u2013'}</Text>) },
    ...(canDelete ? [{ key: 'actions', header: '', width: 90, align: 'right' as const, cell: (f: Row) => delBtn(f) ?? <Text /> }] : []),
  ];
  const card = (f: Row) => (
    <View style={{ padding: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Stars n={f.rating ?? 0} /><Text style={{ color: C.soft, fontSize: 12 }}>Table {f.tableLabel} {'\u00b7'} {fmtDateTime(f.createdAt)}</Text></View>
      {f.notes ? <Text style={{ color: C.ink }}>{f.notes}</Text> : null}
      {who(f) ? <Text style={{ color: C.soft, fontSize: 13 }}>{who(f)}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{f.consentMarketing ? <Badge text="OK to message" tone="ok" /> : null}{delBtn(f)}</View>
    </View>
  );

  return (
    <Screen title="Customers" sub={q.data?.averageRating ? `Average rating ${q.data.averageRating} / 5 \u00b7 ${total} responses` : 'Feedback from table QR codes'}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        {q.error ? <ErrorNote error={q.error} /> : !q.isLoading && total === 0 ? <Card><Empty title="No feedback yet" hint="Customers scan the QR card on the table and share their thoughts." /></Card> : (
          <>
            <Card style={{ padding: 12, gap: 10 }}>
              <View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Name, phone, note, table" /></View>
              <Chips scroll value={rating} onChange={(v) => { setRating(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'All ratings' }, { value: '5', label: '5 \u2605' }, { value: '4', label: '4 \u2605' }, { value: '3', label: '3 \u2605' }, { value: 'LOW', label: '1\u20132 \u2605' }]} />
              <Chips value={msg} onChange={(v) => { setMsg(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'Everyone' }, { value: 'OK', label: 'OK to message' }]} />
            </Card>
            <DataTable columns={columns} rows={paged.slice} rowKey={(f) => f._id} sort={sort} onSort={(s) => { setSort(s); paged.resetPage(); }} renderCard={card} loading={q.isLoading}
              empty={<Card><Empty title="No feedback matches" />{dirty ? <View style={{ alignItems: 'center', paddingBottom: 16 }}><Btn title="Reset filters" variant="soft" onPress={reset} /></View> : null}</Card>}
              footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
