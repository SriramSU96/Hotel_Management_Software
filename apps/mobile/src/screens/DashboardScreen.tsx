import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, qs } from '../lib/api';
import { useAuth } from '../lib/auth';
import { inr } from '../lib/format';
import { C } from '../theme';
import { Card, Chips, ErrorNote, Screen, Skeleton } from '../components/ui';

type Range = 'today' | 'yesterday' | '7d' | '30d';
interface Summary {
  range: { label: string };
  current: { orders: number; netPaise: number; avgOrderPaise: number; cashPaise: number; upiPaise: number; pendingPaise: number; expensesPaise: number; cancelled: number };
  previous: { netPaise: number } | null;
  daily: { date: string; salesPaise: number }[];
  hourly: { hour: number; orders: number }[];
  live: { cooking: number; ready: number; unpaidCount: number; unpaidPaise: number };
  peak: { hour: number; orders: number } | null;
  topByQty: { name: string; qty: number }[];
  lowStock: { name: string; qty: number; unit: string; reorderLevel: number }[];
}

const hour12 = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;

export default function DashboardScreen() {
  const { user } = useAuth();
  const [range, setRange] = useState<Range>('today');
  const q = useQuery({ queryKey: ['summary', range], queryFn: () => api<Summary>(`/reports/summary?${qs({ range })}`), refetchInterval: 30_000 });
  const [w, setW] = useState(0);
  const cols = w >= 900 ? 3 : w >= 560 ? 2 : 1;
  const basis = cols === 1 ? '100%' : (`${Math.floor(100 / cols) - 2}%` as `${number}%`);
  const d = q.data;
  const delta = d?.previous && d.previous.netPaise > 0 ? Math.round(((d.current.netPaise - d.previous.netPaise) / d.previous.netPaise) * 100) : null;
  const dayMax = Math.max(1, ...(d?.daily ?? []).map((x) => x.salesPaise));
  const hours = (d?.hourly ?? []).filter((h) => h.orders > 0);
  const hrFrom = hours.length ? Math.max(0, Math.min(...hours.map((h) => h.hour)) - 0) : 0;
  const hrTo = hours.length ? Math.max(...hours.map((h) => h.hour)) : 0;
  const hourRows = (d?.hourly ?? []).filter((h) => h.hour >= hrFrom && h.hour <= hrTo);
  const hMax = Math.max(1, ...hourRows.map((h) => h.orders));
  const topMax = Math.max(1, ...(d?.topByQty ?? []).map((x) => x.qty));
  const split = d ? d.current.cashPaise + d.current.upiPaise : 0;
  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';

  const kpi = (label: string, value: string, tone?: string) => (
    <Card key={label} style={{ flexGrow: 1, flexBasis: cols === 1 ? '47%' : 140, padding: 14, borderRadius: 16 }}>
      <Text style={{ color: C.soft, fontSize: 13 }}>{label}</Text>
      <Text style={{ fontSize: 26, fontWeight: '700', letterSpacing: -0.5, color: tone ?? C.ink, marginTop: 2 }}>{value}</Text>
    </Card>
  );

  return (
    <Screen title="Dashboard" sub={`${hello}, ${user?.name ?? ''}`}>
      <ScrollView onLayout={(e) => setW(e.nativeEvent.layout.width)} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} tintColor={C.forest} />} contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }}>
        <Chips<Range> scroll value={range} onChange={setRange} options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }]} />
        {q.error ? <ErrorNote error={q.error} /> : !d ? <Skeleton height={220} /> : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <View style={{ flexGrow: 1, flexBasis: cols === 1 ? '100%' : '48%', backgroundColor: C.side, borderRadius: 20, padding: 18, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: 'rgba(255,255,255,.8)', fontSize: 14 }}>Net sales</Text>
                  {delta !== null ? <View style={{ backgroundColor: C.goldSoft, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ color: '#8a5a0b', fontWeight: '700', fontSize: 12 }}>{delta >= 0 ? '+' : ''}{delta}% vs before</Text></View> : null}
                </View>
                <Text style={{ color: '#fff', fontSize: 40, fontWeight: '700', letterSpacing: -1 }}>{inr(d.current.netPaise, { short: true })}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 54, marginTop: 8 }}>
                  {d.daily.map((x, i) => <View key={x.date} style={{ flex: 1, height: Math.max(6, Math.round((x.salesPaise / dayMax) * 54)), borderRadius: 4, backgroundColor: i === d.daily.length - 1 ? C.goldLine : '#3f7a62' }} />)}
                </View>
                <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 12 }}>Last 7 days</Text>
              </View>
              <View style={{ flexGrow: 1, flexBasis: cols === 1 ? '100%' : '48%', flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {kpi('Orders', String(d.current.orders))}
                {kpi('Average bill', inr(d.current.avgOrderPaise, { short: true }))}
                {kpi('Open unpaid', inr(d.live.unpaidPaise, { short: true }), d.live.unpaidPaise > 0 ? C.bad : undefined)}
                {kpi('Expenses', inr(d.current.expensesPaise, { short: true }))}
              </View>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <Card style={{ flexBasis: basis, flexGrow: 1, padding: 16, gap: 11 }}>
                <Text style={{ fontWeight: '700', fontSize: 15, color: C.ink }}>Right now</Text>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1, backgroundColor: C.goldSoft, borderRadius: 12, padding: 12 }}><Text style={{ fontSize: 24, fontWeight: '800', color: '#8a5a0b' }}>{d.live.cooking}</Text><Text style={{ color: '#8a5a0b' }}>Cooking</Text></View>
                  <View style={{ flex: 1, backgroundColor: C.forestSoft, borderRadius: 12, padding: 12 }}><Text style={{ fontSize: 24, fontWeight: '800', color: C.forest }}>{d.live.ready}</Text><Text style={{ color: C.forest }}>Ready</Text></View>
                </View>
                <Text style={{ color: C.soft }}>{d.live.unpaidCount} unpaid {d.live.unpaidCount === 1 ? 'bill' : 'bills'} {'\u00b7'} {d.current.cancelled} cancelled</Text>
              </Card>

              <Card style={{ flexBasis: basis, flexGrow: 1, padding: 16, gap: 11 }}>
                <Text style={{ fontWeight: '700', fontSize: 15, color: C.ink }}>Payments</Text>
                <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: '#ece9df' }}>
                  <View style={{ flex: Math.max(d.current.cashPaise, split ? 0 : 1), backgroundColor: C.forest }} />
                  <View style={{ flex: d.current.upiPaise, backgroundColor: C.goldLine }} />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.ink }}>{'\u25cf'} Cash</Text><Text style={{ fontWeight: '700', color: C.ink }}>{inr(d.current.cashPaise, { short: true })}</Text></View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.ink }}><Text style={{ color: C.goldLine }}>{'\u25cf'}</Text> UPI</Text><Text style={{ fontWeight: '700', color: C.ink }}>{inr(d.current.upiPaise, { short: true })}</Text></View>
              </Card>

              <Card style={{ flexBasis: basis, flexGrow: 1, padding: 16, gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: '700', fontSize: 15, color: C.ink }}>Busiest hours</Text>
                  {d.peak ? <View style={{ backgroundColor: C.goldSoft, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ color: '#8a5a0b', fontWeight: '700', fontSize: 12 }}>{hour12(d.peak.hour)} peak</Text></View> : null}
                </View>
                {hourRows.length === 0 ? <Text style={{ color: C.soft }}>No orders yet.</Text> : (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 5, height: 110 }}>
                    {hourRows.map((h) => (
                      <View key={h.hour} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 5 }}>
                        <View style={{ width: '100%', height: Math.max(4, Math.round((h.orders / hMax) * 80)), borderRadius: 5, backgroundColor: d.peak?.hour === h.hour ? C.goldLine : '#cfe0d6' }} />
                        <Text style={{ fontSize: 10, color: C.soft }}>{h.hour % 12 === 0 ? 12 : h.hour % 12}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </Card>

              <Card style={{ flexBasis: basis, flexGrow: 1, padding: 16, gap: 11 }}>
                <Text style={{ fontWeight: '700', fontSize: 15, color: C.ink }}>Top items</Text>
                {d.topByQty.length === 0 ? <Text style={{ color: C.soft }}>No sales yet.</Text> : d.topByQty.slice(0, 5).map((p, i) => (
                  <View key={p.name}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}><Text style={{ fontWeight: '500', color: C.ink }}>{p.name}</Text><Text style={{ fontWeight: '700', color: C.ink }}>{p.qty}</Text></View>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: '#ece9df', overflow: 'hidden' }}><View style={{ width: `${Math.round((p.qty / topMax) * 100)}%` as `${number}%`, height: 8, borderRadius: 4, backgroundColor: i === 2 ? C.goldLine : C.forest }} /></View>
                  </View>
                ))}
              </Card>

              <Card style={{ flexBasis: basis, flexGrow: 1, padding: 16, gap: 8, borderColor: d.lowStock.length ? '#e7c3bd' : C.line }}>
                <Text style={{ fontWeight: '700', fontSize: 15, color: C.ink }}>Needs refilling</Text>
                {d.lowStock.length === 0 ? <Text style={{ color: C.ok, fontWeight: '600' }}>All stocked up</Text> : d.lowStock.slice(0, 5).map((s) => (
                  <View key={s.name} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 }}>
                    <Text style={{ fontWeight: '600', color: C.ink }}>{s.name}</Text>
                    <View style={{ backgroundColor: s.qty <= 0 ? C.badSoft : C.goldSoft, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ color: s.qty <= 0 ? C.bad : '#8a5a0b', fontWeight: '700', fontSize: 12 }}>{s.qty} {s.unit}</Text></View>
                  </View>
                ))}
              </Card>
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
