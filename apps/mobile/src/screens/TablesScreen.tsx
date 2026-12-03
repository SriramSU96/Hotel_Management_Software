import { useState } from 'react';
import { Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, getBaseUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Empty, ErrorNote, Input, Screen, Sheet, Skeleton } from '../components/ui';

interface Tbl { _id: string; label: string; capacity?: number; activeOrderId?: string | null; publicToken: string }

const origin = () => getBaseUrl() || (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '');

export default function TablesScreen() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['tables'], queryFn: () => api<{ tables: Tbl[] }>('/tables').then((r) => r.tables), refetchInterval: 15_000 });
  const [sel, setSel] = useState<Tbl | null>(null);
  const [adding, setAdding] = useState(false);
  const t = q.data ?? [];
  const busy = t.filter((x) => x.activeOrderId).length;
  return (
    <Screen title="Tables & QR" sub={q.data ? `${t.length} tables \u00b7 ${busy} busy` : undefined} action={can('tables.manage') ? <Btn title="+ Add table" size="sm" onPress={() => setAdding(true)} /> : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }}>
        {q.error ? <ErrorNote error={q.error} /> : q.isLoading ? <Skeleton height={160} /> : t.length === 0 ? <Card><Empty title="No tables yet" hint="Add tables so customers can scan a QR code and leave feedback." /></Card> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {t.map((x) => {
              const b = !!x.activeOrderId;
              return (
                <Pressable key={x._id} onPress={() => setSel(x)} accessibilityRole="button" accessibilityLabel={`Table ${x.label} ${b ? 'busy' : 'free'}`}
                  style={{ width: 110, height: 100, borderRadius: 16, borderWidth: 1, borderColor: b ? '#e5cf9f' : C.line, backgroundColor: b ? C.goldSoft : C.card, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                  <Text style={{ fontSize: 26, fontWeight: '800', color: b ? '#8a5a0b' : C.ink }}>{x.label}</Text>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: b ? '#8a5a0b' : C.ok }}>{b ? 'Busy' : 'Free'}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
      {sel && <TableSheet t={sel} canEdit={can('tables.manage')} onClose={() => setSel(null)} />}
      {adding && <AddTable onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function TableSheet({ t, canEdit, onClose }: { t: Tbl; canEdit: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState(t.label);
  const [cap, setCap] = useState(String(t.capacity ?? ''));
  const [confirm, setConfirm] = useState<'rotate' | 'hide' | null>(null);
  const url = `${origin()}/f/${t.publicToken}`;
  const done = () => { qc.invalidateQueries({ queryKey: ['tables'] }); onClose(); };
  const save = useMutation({ mutationFn: () => api(`/tables/${t._id}`, { method: 'PUT', body: { label: label.trim(), capacity: cap ? Number(cap) : undefined } }), onSuccess: () => { toast.ok('Saved'); done(); }, onError: (e) => toast.error(errText(e)) });
  const rotate = useMutation({ mutationFn: () => api(`/tables/${t._id}/rotate-qr`, { method: 'POST', body: {} }), onSuccess: () => { toast.ok('New QR link created. Reprint the QR card.'); done(); }, onError: (e) => toast.error(errText(e)) });
  const hide = useMutation({ mutationFn: () => api(`/tables/${t._id}`, { method: 'PUT', body: { active: false } }), onSuccess: () => { toast.ok('Table hidden'); done(); }, onError: (e) => toast.error(errText(e)) });
  return (
    <Sheet open onClose={onClose} title={`Table ${t.label}`}>
      <Badge text={t.activeOrderId ? 'Busy - open order' : 'Free'} tone={t.activeOrderId ? 'warn' : 'ok'} />
      <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 12, gap: 8 }}>
        <Text style={{ fontWeight: '700', color: C.ink }}>Customer feedback link</Text>
        <Text selectable style={{ color: C.soft, fontSize: 13 }}>{url}</Text>
        <Btn title="Share link" variant="soft" onPress={() => Share.share({ message: url }).catch(() => {})} />
        <Text style={{ color: C.soft, fontSize: 12 }}>QR cards are printed from the web app (Tables page).</Text>
      </View>
      {canEdit && (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Input label="Table name" value={label} onChangeText={setLabel} /></View>
            <View style={{ flex: 1 }}><Input label="Seats" keyboardType="number-pad" value={cap} onChangeText={setCap} /></View>
          </View>
          <ErrorNote error={save.error ?? rotate.error ?? hide.error} />
          <Btn title="Save" size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={label.trim().length < 1} />
          {confirm ? (
            <View style={{ gap: 8, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12 }}>
              <Text style={{ color: C.ink }}>{confirm === 'rotate' ? 'The old QR card stops working. Continue?' : 'The table disappears from the order screen. Continue?'}</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Btn title="Back" variant="ghost" style={{ flex: 1 }} onPress={() => setConfirm(null)} />
                <Btn title="Yes" variant="danger" style={{ flex: 1 }} onPress={() => (confirm === 'rotate' ? rotate : hide).mutate()} busy={rotate.isPending || hide.isPending} />
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn title="New QR link" variant="ghost" style={{ flex: 1 }} onPress={() => setConfirm('rotate')} />
              <Btn title="Hide table" variant="ghost" style={{ flex: 1 }} onPress={() => setConfirm('hide')} disabled={!!t.activeOrderId} />
            </View>
          )}
        </>
      )}
    </Sheet>
  );
}

function AddTable({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState('');
  const [cap, setCap] = useState('4');
  const save = useMutation({ mutationFn: () => api('/tables', { body: { label: label.trim(), capacity: cap ? Number(cap) : undefined } }), onSuccess: () => { toast.ok('Table added'); qc.invalidateQueries({ queryKey: ['tables'] }); onClose(); }, onError: (e) => toast.error(errText(e)) });
  return (
    <Sheet open onClose={onClose} title="Add table">
      <Input label="Table name or number" value={label} onChangeText={setLabel} placeholder="9" />
      <Input label="Seats" keyboardType="number-pad" value={cap} onChangeText={setCap} />
      <ErrorNote error={save.error} />
      <Btn title="Add table" size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={label.trim().length < 1} />
    </Sheet>
  );
}
