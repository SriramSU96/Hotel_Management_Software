import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '../lib/api';
import { fmtDateTime, inr } from '../lib/format';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Empty, ErrorNote, Input, Screen, Skeleton } from '../components/ui';

interface Bill { id: string; billNo: string; type: string; items: { name: string; qty: number; note?: string }[]; totalPaise: number; paymentStatus: string; status: string; channel: string | null; sentAt: string | null; sentByName: string | null; phoneLast4: string | null; verifiedAt: string | null; verifiedByName: string | null }
type Verdict = 'GENUINE' | 'ALREADY_VERIFIED' | 'NOT_FOUND' | 'NOT_SENT' | 'NOT_PAID' | 'CANCELLED' | 'REFUNDED';

const WORDS: Record<Verdict, { title: string; tone: 'ok' | 'bad' | 'warn'; hint: string }> = {
  GENUINE: { title: 'Real bill', tone: 'ok', hint: 'Sent by AMMAS and paid. Not used before.' },
  ALREADY_VERIFIED: { title: 'Already verified', tone: 'bad', hint: 'Do not accept it again.' },
  NOT_FOUND: { title: 'Bill not found', tone: 'bad', hint: 'Check the number and try again.' },
  NOT_SENT: { title: 'Not sent by AMMAS', tone: 'bad', hint: 'This bill was not sent digitally. It is fake.' },
  NOT_PAID: { title: 'Not paid', tone: 'warn', hint: 'This bill is not paid.' },
  CANCELLED: { title: 'Cancelled order', tone: 'bad', hint: 'This order was cancelled.' },
  REFUNDED: { title: 'Refunded', tone: 'bad', hint: 'This bill was refunded.' },
};

export default function VerifyScreen() {
  const qc = useQueryClient();
  const [input, setInput] = useState('');
  const [res, setRes] = useState<{ verdict: Verdict; bill: Bill | null } | null>(null);
  const list = useQuery({ queryKey: ['digital-bills'], queryFn: () => api<{ bills: Bill[] }>('/bills/digital'), refetchInterval: 20_000 });

  const check = useMutation({
    mutationFn: (bill: string) => api<{ verdict: Verdict; bill: Bill | null }>(`/bills/verify?${qs({ bill })}`),
    onSuccess: (r) => setRes(r), onError: (e) => { setRes(null); toast.error(errText(e)); },
  });
  const mark = useMutation({
    mutationFn: (id: string) => api<{ verdict: Verdict; bill: Bill }>(`/bills/${id}/verified`, { method: 'POST', body: {} }),
    onSuccess: (r) => { toast.ok('Marked as verified'); setRes({ verdict: 'GENUINE', bill: r.bill }); qc.invalidateQueries({ queryKey: ['digital-bills'] }); },
    onError: (e) => { toast.error(errText(e)); if (res?.bill) check.mutate(res.bill.billNo); },
  });
  const run = (v: string) => { setInput(v); if (v.trim()) check.mutate(v.trim()); };
  const w = res ? (res.verdict === 'GENUINE' && res.bill?.verifiedAt ? { title: 'Verified', tone: 'ok' as const, hint: 'Marked as verified. It cannot be used again.' } : WORDS[res.verdict]) : null;
  const b = res?.bill ?? null;

  return (
    <Screen title="Verify bills" sub="Check a digital bill the customer shows you">
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Card style={{ padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>Check a bill</Text>
          <Input value={input} onChangeText={setInput} placeholder="12 or AM-20261120-0012" autoCapitalize="characters" onSubmitEditing={() => run(input)} returnKeyType="search" style={{ fontSize: 22, minHeight: 60 }} />
          <Btn title="Check bill" size="lg" onPress={() => run(input)} busy={check.isPending} disabled={!input.trim()} />
        </Card>

        {w && (
          <Card style={{ padding: 16, gap: 10, borderWidth: 2, borderColor: w.tone === 'ok' ? C.ok : w.tone === 'warn' ? C.goldLine : '#e7c3bd' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontSize: 20, fontWeight: '800', color: w.tone === 'ok' ? C.ok : w.tone === 'warn' ? '#8a5a0b' : C.bad }}>{w.title}</Text><Badge text={res!.verdict.replace('_', ' ').toLowerCase()} tone={w.tone} /></View>
            <Text style={{ color: C.soft }}>{w.hint}</Text>
            {b && (
              <>
                <Text style={{ fontWeight: '700', color: C.ink }}>{b.billNo} {'\u00b7'} {inr(b.totalPaise)} {'\u00b7'} {b.paymentStatus === 'PAID' ? 'paid' : b.paymentStatus.toLowerCase()}</Text>
                <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12 }}>
                  {b.items.map((i, k) => <View key={k} style={{ padding: 10, borderTopWidth: k === 0 ? 0 : 1, borderColor: C.line }}><Text style={{ color: C.ink }}><Text style={{ fontWeight: '800' }}>{i.qty}</Text> {'\u00d7'} {i.name}</Text></View>)}
                </View>
                <Text style={{ color: C.soft, fontSize: 13 }}>
                  {b.sentAt ? `Sent on ${b.channel === 'SMS' ? 'SMS' : 'WhatsApp'} ${fmtDateTime(b.sentAt)}${b.sentByName ? ` by ${b.sentByName}` : ''}${b.phoneLast4 ? ` to ${'\u2022\u2022\u2022\u2022'}${b.phoneLast4}` : ''}` : 'Not sent digitally'}
                  {b.verifiedAt ? `\nVerified ${fmtDateTime(b.verifiedAt)}${b.verifiedByName ? ` by ${b.verifiedByName}` : ''}` : ''}
                </Text>
                {res!.verdict === 'GENUINE' && !b.verifiedAt ? <Btn title="Mark as verified" size="lg" onPress={() => mark.mutate(b.id)} busy={mark.isPending} /> : null}
              </>
            )}
          </Card>
        )}

        <Text style={{ fontWeight: '700', fontSize: 16, color: C.ink, marginTop: 4 }}>Digital bills sent today</Text>
        {list.error ? <ErrorNote error={list.error} /> : list.isLoading ? <Skeleton height={100} /> : (list.data?.bills.length ?? 0) === 0 ? <Card><Empty title="No digital bills sent today" /></Card> : (
          <Card>
            {list.data!.bills.map((x, i) => (
              <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: i === 0 ? 0 : 1, borderColor: C.line }}>
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '700', color: C.ink }}>{x.billNo}</Text><Text style={{ color: C.soft, fontSize: 13 }}>{x.channel === 'SMS' ? 'SMS' : 'WhatsApp'} {'\u00b7'} {'\u2022\u2022\u2022\u2022'}{x.phoneLast4} {'\u00b7'} {inr(x.totalPaise, { short: true })}</Text></View>
                {x.verifiedAt ? <Badge text="Verified" tone="ok" /> : <Btn title="Check" size="sm" variant="soft" onPress={() => run(x.billNo)} />}
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
