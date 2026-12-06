import { useState } from 'react';
import { Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import * as Print from 'expo-print';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiText, getBaseUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useSettings } from '../lib/queries';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Empty, ErrorNote, Input, Screen, Sheet, Skeleton } from '../components/ui';

interface Tbl { _id: string; label: string; capacity?: number; activeOrderId?: string | null; publicToken: string }

const origin = () => getBaseUrl() || (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '');

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** One printable QR card per table (restaurant name, "scan to share feedback", QR, table number): opens the system print / save-as-PDF dialog. */
async function printQr(tables: Tbl[], restaurant: string) {
  const cards: string[] = [];
  for (const t of tables) {
    const svg = await apiText(`/tables/${t._id}/qr.svg`);
    cards.push(`<section class="card"><h1>${esc(restaurant)}</h1><p class="sub">Scan to share your feedback</p><div class="qr">${svg}</div><h2>Table ${esc(t.label)}</h2></section>`);
  }
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>@page{margin:12mm}body{margin:0;font-family:Helvetica,Arial,sans-serif;color:#1b201c}.card{page-break-after:always;border:3px solid #17513a;border-radius:24px;padding:36px 24px;text-align:center;margin:0 auto;max-width:420px}h1{margin:0;color:#17513a;font-size:28px;letter-spacing:.06em}.sub{margin:8px 0 18px;color:#666d63;font-size:16px}.qr svg{width:300px;height:300px}h2{margin:18px 0 0;font-size:40px}</style></head><body>${cards.join('')}</body></html>`;
  await Print.printAsync({ html });
}

export default function TablesScreen() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['tables'], queryFn: () => api<{ tables: Tbl[] }>('/tables').then((r) => r.tables), refetchInterval: 15_000 });
  const [sel, setSel] = useState<Tbl | null>(null);
  const [adding, setAdding] = useState(false);
  const t = q.data ?? [];
  const restaurant = useSettings().data?.settings.restaurantName ?? 'AMMAS';
  const printAll = useMutation({ mutationFn: () => printQr(t, restaurant), onError: (e) => toast.error(errText(e)) });
  const busy = t.filter((x) => x.activeOrderId).length;
  return (
    <Screen title="Tables & QR" sub={q.data ? `${t.length} tables \u00b7 ${busy} busy` : undefined} action={can('tables.manage') ? <View style={{ flexDirection: 'row', gap: 8 }}><Btn title="Print all QR cards" size="sm" variant="ghost" onPress={() => printAll.mutate()} busy={printAll.isPending} disabled={t.length === 0} /><Btn title="+ Add table" size="sm" onPress={() => setAdding(true)} /></View> : undefined}>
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
      {sel && <TableSheet t={sel} canEdit={can('tables.manage')} restaurant={restaurant} onClose={() => setSel(null)} />}
      {adding && <AddTable onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function TableSheet({ t, canEdit, restaurant, onClose }: { t: Tbl; canEdit: boolean; restaurant: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState(t.label);
  const [cap, setCap] = useState(String(t.capacity ?? ''));
  const [confirm, setConfirm] = useState<'rotate' | 'hide' | null>(null);
  const url = `${origin()}/f/${t.publicToken}`;
  const done = () => { qc.invalidateQueries({ queryKey: ['tables'] }); onClose(); };
  const save = useMutation({ mutationFn: () => api(`/tables/${t._id}`, { method: 'PUT', body: { label: label.trim(), capacity: cap ? Number(cap) : undefined } }), onSuccess: () => { toast.ok('Saved'); done(); }, onError: (e) => toast.error(errText(e)) });
  const rotate = useMutation({ mutationFn: () => api(`/tables/${t._id}/rotate-qr`, { method: 'POST', body: {} }), onSuccess: () => { toast.ok('New QR link created. Reprint the QR card.'); done(); }, onError: (e) => toast.error(errText(e)) });
  const hide = useMutation({ mutationFn: () => api(`/tables/${t._id}`, { method: 'PUT', body: { active: false } }), onSuccess: () => { toast.ok('Table hidden'); done(); }, onError: (e) => toast.error(errText(e)) });
  const printOne = useMutation({ mutationFn: () => printQr([t], restaurant), onError: (e) => toast.error(errText(e)) });
  return (
    <Sheet open onClose={onClose} title={`Table ${t.label}`}>
      <Badge text={t.activeOrderId ? 'Busy - open order' : 'Free'} tone={t.activeOrderId ? 'warn' : 'ok'} />
      <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 12, gap: 8 }}>
        <Text style={{ fontWeight: '700', color: C.ink }}>Customer feedback link</Text>
        <Text selectable style={{ color: C.soft, fontSize: 13 }}>{url}</Text>
        <Btn title="Share link" variant="soft" onPress={() => Share.share({ message: url }).catch(() => {})} />
        {canEdit && <Btn title="Print QR card" onPress={() => printOne.mutate()} busy={printOne.isPending} />}
        <Text style={{ color: C.soft, fontSize: 12 }}>The card opens the print dialog: print it, or save it as a PDF.</Text>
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
