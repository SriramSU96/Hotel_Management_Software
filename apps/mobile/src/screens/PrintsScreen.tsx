import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime } from '../lib/format';
import { includesText, usePaged } from '../lib/paging';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Chips, Empty, ErrorNote, Pager, Screen, SearchBox, Skeleton } from '../components/ui';
import { DataTable, type Column } from '../components/DataTable';

const tone = (s: string) => (s === 'PRINTED' ? 'ok' : s === 'FAILED' ? 'bad' : s === 'CANCELLED' ? 'info' : 'warn') as 'ok' | 'bad' | 'info' | 'warn';
const label = (s: string) => (s === 'SENT' ? 'Sent, not confirmed' : s.charAt(0) + s.slice(1).toLowerCase());
const actionable = (s: string) => ['FAILED', 'SENT', 'QUEUED'].includes(s);

export default function PrintsScreen() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const st = useQuery({ queryKey: ['print-status'], queryFn: () => api<any>('/printing/status'), refetchInterval: 8_000 });
  const jobs = useQuery({ queryKey: ['print-jobs'], queryFn: () => api<{ jobs: any[] }>('/printing/jobs'), refetchInterval: 8_000 });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['print-jobs'] }); qc.invalidateQueries({ queryKey: ['print-status'] }); };
  const retry = useMutation({ mutationFn: (id: string) => api(`/printing/jobs/${id}/retry`, { method: 'POST', body: {} }), onSuccess: () => { toast.info('Printing...'); refresh(); }, onError: (e) => toast.error(errText(e)) });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/printing/jobs/${id}/cancel`, { method: 'POST', body: {} }), onSuccess: refresh, onError: (e) => toast.error(errText(e)) });
  const test = useMutation({ mutationFn: () => api('/printing/test', { method: 'POST', body: {} }), onSuccess: () => { toast.info('Test page sent'); refresh(); }, onError: (e) => toast.error(errText(e)) });
  const retryAll = async () => { for (const j of (jobs.data?.jobs ?? []).filter((x) => x.status === 'FAILED')) await retry.mutateAsync(j._id).catch(() => {}); };

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const rows = useMemo(() => (jobs.data?.jobs ?? []).filter((j) => (status === 'ALL' || j.status === status) && includesText([j.billNo ?? 'test', j.lastError], search)), [jobs.data, search, status]);
  const paged = usePaged(rows, 10);
  const s = st.data;
  const failed = (jobs.data?.jobs ?? []).filter((j) => j.status === 'FAILED').length;
  const manage = can('printers.manage');
  const kind = (j: any) => `${j.kind === 'BILL' ? 'Bill' : 'Kitchen ticket'}${j.isCopy ? ' (copy)' : ''}`;
  const buttons = (j: any) => (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {actionable(j.status) && <Btn title="Retry" size="sm" variant="soft" onPress={() => retry.mutate(j._id)} disabled={retry.isPending || j.status === 'QUEUED'} />}
      {manage && actionable(j.status) && <Btn title="Cancel" size="sm" variant="ghost" onPress={() => cancel.mutate(j._id)} />}
    </View>
  );

  const columns: Column<any>[] = [
    { key: 'billNo', header: 'Bill no', width: 160, cell: (j) => <Text style={{ fontWeight: '700', color: C.ink }}>{j.billNo ?? 'Test'}</Text> },
    { key: 'kind', header: 'Type', width: 150, cell: (j) => <Text style={{ color: C.ink }}>{kind(j)}</Text> },
    { key: 'at', header: 'Date & time', width: 150, cell: (j) => <Text style={{ color: C.soft }}>{fmtDateTime(j.createdAt)}</Text> },
    { key: 'tries', header: 'Tries', width: 60, cell: (j) => <Text style={{ color: C.ink }}>{j.attempts}</Text> },
    { key: 'err', header: 'Details', cell: (j) => <Text numberOfLines={1} style={{ color: C.soft }}>{j.lastError || '\u2013'}</Text> },
    { key: 'status', header: 'Status', width: 170, cell: (j) => <Badge text={label(j.status)} tone={tone(j.status)} /> },
    { key: 'actions', header: '', width: 170, align: 'right', cell: buttons },
  ];
  const card = (j: any) => (
    <View style={{ padding: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontWeight: '700', color: C.ink }}>{j.billNo ?? 'Test'} {'\u00b7'} {kind(j)}</Text><Badge text={label(j.status)} tone={tone(j.status)} /></View>
      <Text style={{ color: C.soft }}>{fmtDateTime(j.createdAt)} {'\u00b7'} {j.attempts} tries{j.lastError ? ` \u00b7 ${j.lastError}` : ''}</Text>
      {buttons(j)}
    </View>
  );

  return (
    <Screen title="Print queue" sub={jobs.data ? `${jobs.data.jobs.length} waiting` : undefined} action={manage ? <Btn title="Print test page" size="sm" variant="soft" onPress={() => test.mutate()} busy={test.isPending} /> : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Card style={{ padding: 16 }}>
          {st.isLoading ? <Skeleton height={48} /> : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <View style={{ width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: s?.printerOk ? C.forestSoft : C.goldSoft }}><Text style={{ fontSize: 22, color: s?.printerOk ? C.forest : '#8a5a0b' }}>{s?.printerOk ? '\u2713' : '!'}</Text></View>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>{s?.printerOk ? 'Printer ready' : s?.bridgeOnline ? 'Printer problem' : 'Print bridge not connected'}</Text>
                <Text style={{ color: C.soft }}>{s?.detail}{s?.lastSeen ? ` \u00b7 seen ${fmtDateTime(s.lastSeen)}` : ''}</Text>
                {!s?.bridgeOnline && <Text style={{ color: '#8a5a0b', marginTop: 2 }}>Printer not connected. Bills are saved and print later.</Text>}
              </View>
              {failed > 0 && <Btn title={`Retry all (${failed})`} onPress={retryAll} />}
            </View>
          )}
        </Card>

        {jobs.error ? <ErrorNote error={jobs.error} /> : !jobs.isLoading && !jobs.data?.jobs.length ? <Card><Empty title="Nothing waiting to print" hint="Every bill and kitchen ticket has been printed." /></Card> : (
          <>
            <Card style={{ padding: 12, gap: 10 }}>
              <View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Bill no or error" /></View>
              <Chips scroll value={status} onChange={(v) => { setStatus(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'All' }, { value: 'FAILED', label: 'Failed' }, { value: 'QUEUED', label: 'Queued' }, { value: 'SENT', label: 'Sent' }, { value: 'PRINTED', label: 'Printed' }, { value: 'CANCELLED', label: 'Cancelled' }]} />
            </Card>
            <DataTable columns={columns} rows={paged.slice} rowKey={(j) => j._id} renderCard={card} loading={jobs.isLoading} empty={<Card><Empty title="No print jobs match" /></Card>}
              footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
