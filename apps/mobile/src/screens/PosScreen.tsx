import { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, assetUrl } from '../lib/api';
import { useAuth, useLocalName } from '../lib/auth';
import { totalsFor, useCart } from '../lib/cart';
import { inr, toPaise } from '../lib/format';
import { priceFor, useCategories, useProducts, useSettings, useTables, type OrderType, type Product } from '../lib/queries';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Btn, Chip, Empty, ErrorNote, Input, SearchBox, Sheet, Skeleton, Stepper } from '../components/ui';
import { OrderPanel } from '../components/OrderSheet';

const CART_W = 380;
type PayChoice = { method: 'CASH' | 'UPI'; given: string };

export default function PosScreen() {
  const [w, setW] = useState(0);
  const wide = w >= 720; // order panel beside the menu on tablets and the browser, bottom bar + sheet on phones
  const nm = useLocalName();
  const qc = useQueryClient();
  const { can } = useAuth();
  const cart = useCart();
  const products = useProducts();
  const cats = useCategories();
  const tables = useTables();
  const settings = useSettings().data?.settings;
  const [cat, setCat] = useState('ALL');
  const [q, setQ] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);

  const placed = !!cart.placedOrderId; // saved: the panel shows its bill, the menu starts a fresh order
  const totals = useMemo(() => totalsFor(cart.lines, cart.discountPaise, settings), [cart.lines, cart.discountPaise, settings]);
  const count = cart.lines.reduce((a, l) => a + l.qty, 0);
  const needsTable = cart.type === 'DINE_IN' && !!settings?.useTables && !cart.tableId;
  const qtyOf = (id: string) => (placed ? 0 : cart.lines.find((l) => l.productId === id)?.qty ?? 0);
  const add = (p: Product) => { if (cart.placedOrderId) cart.reset(); cart.add(p); };

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (products.data ?? []).filter((p) => (cat === 'ALL' || p.categoryId === cat) && (!term || p.name.toLowerCase().includes(term) || (p.nameTa ?? '').includes(term)));
  }, [products.data, cat, q]);
  const quick = useMemo(() => (products.data ?? []).filter((p) => p.starred && p.status === 'AVAILABLE'), [products.data]);

  const place = useMutation({
    // One tap: confirm the order and, when a payment is chosen, take it too. If the payment fails the order is still
    // saved and the panel shows the unpaid bill so the cashier can try again.
    mutationFn: async (pay?: PayChoice) => {
      const r = await api<{ order: { _id: string; totalPaise: number; paidPaise: number } }>('/orders', {
        body: {
          idempotencyKey: cart.key, type: cart.type, tableId: cart.tableId, confirm: true,
          items: cart.lines.map((l) => ({ productId: l.productId, qty: l.qty, note: l.note })),
          discountPaise: cart.discountPaise || undefined, customerName: cart.customerName || undefined, customerPhone: cart.customerPhone || undefined,
        },
      });
      const id = r.order._id;
      const due = r.order.totalPaise - r.order.paidPaise;
      let paid = false;
      let payError: unknown = null;
      if (pay && due > 0) {
        try {
          await api(`/orders/${id}/payments`, {
            body: {
              idempotencyKey: `${cart.key}-pay`, method: pay.method, amountPaise: due,
              tenderedPaise: pay.method === 'CASH' && pay.given ? toPaise(pay.given) : undefined,
              upiVerified: pay.method === 'UPI' ? true : undefined, // tapping Confirm & pay is the cashier's confirmation
            },
          });
          paid = true;
        } catch (e) { payError = e; }
      }
      return { id, paid, payError };
    },
    onSuccess: ({ id, paid, payError }) => {
      cart.setPlaced(id);
      if (payError) toast.error(`Order saved, payment not taken: ${errText(payError)}`); else if (paid) toast.ok('Paid');
      qc.invalidateQueries({ queryKey: ['tables'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['order', id] });
    },
    // the cart is kept on any failure; the same key makes a retry safe
    onError: (e) => { toast.error(errText(e)); qc.invalidateQueries({ queryKey: ['products'] }); qc.invalidateQueries({ queryKey: ['tables'] }); },
  });

  const gap = 12;
  const pad = 16;
  const areaW = (wide ? w - CART_W : w) - pad * 2;
  const cols = Math.max(2, Math.floor((areaW + gap) / (170 + gap)));
  const tileW = Math.max(120, Math.floor((areaW - gap * (cols - 1)) / cols));

  const header = (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      {quick.length > 0 && !q.trim() && (
        <View style={{ gap: 6 }}>
          <Text style={{ color: C.gold, fontWeight: '700', fontSize: 13 }}>{'\u2605'} Quick order</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {quick.map((p) => {
              const n = qtyOf(p._id);
              return (
                <Pressable key={p._id} onPress={() => add(p)} style={{ width: 132, minHeight: 58, borderRadius: 12, borderWidth: n > 0 ? 2 : 1, borderColor: n > 0 ? C.forest : C.goldLine, backgroundColor: n > 0 ? C.card : C.goldSoft, padding: 10, justifyContent: 'center' }}>
                  <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: '600', color: C.ink }}>{nm(p)}</Text>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: C.forest }}>{inr(priceFor(p, cart.type), { short: true })}</Text>
                  {n > 0 ? <View style={{ position: 'absolute', right: 6, bottom: 6, minWidth: 22, height: 22, borderRadius: 6, backgroundColor: C.forest, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{n}</Text></View> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
      <View style={{ flexDirection: 'row' }}><SearchBox value={q} onChange={setQ} placeholder="Search food" /></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label="All" active={cat === 'ALL'} onPress={() => setCat('ALL')} />
        {(cats.data ?? []).filter((c) => c.active).map((c) => <Chip key={c._id} label={nm(c)} active={cat === c._id} onPress={() => setCat(c._id)} />)}
      </ScrollView>
    </View>
  );

  const finish = () => { cart.reset(); setCartOpen(false); };
  const panel = cart.placedOrderId ? (
    <View style={{ padding: 16 }}><OrderPanel compact orderId={cart.placedOrderId} onClose={finish} /></View>
  ) : (
    <CartPanel totals={totals} count={count} needsTable={needsTable} busy={place.isPending} error={place.error} onConfirm={(pay) => place.mutate(pay)} canPay={can('payments.record')} onNote={setNoteFor}
      tables={tables.data ?? []} parcel={!!settings?.parcelEnabled} useTables={!!settings?.useTables} discounts={!!settings?.discountsEnabled && can('orders.discount')} />
  );

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flex: 1, flexDirection: 'row', backgroundColor: C.bg }}>
      {w === 0 ? null : (
        <>
          <View style={{ flex: 1 }}>
            <View style={{ paddingHorizontal: pad, paddingTop: 16, paddingBottom: 8 }}>
              <Text style={{ fontSize: 26, fontWeight: '700', color: C.ink, letterSpacing: -0.4 }}>New order</Text>
            </View>
            {products.isLoading ? (
              <View style={{ padding: pad, gap }}><Skeleton height={44} />{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} height={150} />)}</View>
            ) : products.error ? (
              <View style={{ padding: pad }}><ErrorNote error={products.error} /></View>
            ) : (
              <FlatList
                key={cols} data={visible} numColumns={cols} keyExtractor={(p) => p._id} extraData={[cart.lines, placed]}
                columnWrapperStyle={cols > 1 ? { gap } : undefined}
                contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: wide ? pad : 120, gap }}
                keyboardShouldPersistTaps="handled"
                ListHeaderComponent={header}
                ListEmptyComponent={<Empty title="Nothing found" hint="Try another word or category." />}
                renderItem={({ item }) => <ProductTile p={item} width={tileW} type={cart.type} qty={qtyOf(item._id)} onAdd={() => add(item)} onSet={(n) => cart.setQty(item._id, n)} />}
              />
            )}

            {!wide && (count > 0 || placed) && (
              <Pressable onPress={() => setCartOpen(true)} style={{ position: 'absolute', left: 16, right: 16, bottom: 16, minHeight: 62, borderRadius: 18, backgroundColor: C.forestDeep, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', elevation: 8, shadowColor: '#0f3d2b', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ backgroundColor: C.gold, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color: '#fff', fontWeight: '800' }}>{count}</Text></View>
                  <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>{placed ? 'View bill' : 'View order'}</Text>
                </View>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{inr(totals.total, { short: true })}</Text>
              </Pressable>
            )}
          </View>

          {wide && <ScrollView style={{ width: CART_W, borderLeftWidth: 1, borderColor: C.line, backgroundColor: C.card }} keyboardShouldPersistTaps="handled">{panel}</ScrollView>}
          {!wide && <Sheet open={cartOpen} onClose={() => setCartOpen(false)} title={placed ? 'Bill' : 'Your order'}>{panel}</Sheet>}
          <NoteSheet id={noteFor} onClose={() => setNoteFor(null)} />
        </>
      )}
    </View>
  );
}

function ProductTile({ p, width, type, qty, onAdd, onSet }: { p: Product; width: number; type: OrderType; qty: number; onAdd: () => void; onSet: (n: number) => void }) {
  const nm = useLocalName();
  const off = p.status !== 'AVAILABLE';
  const uri = assetUrl(p.imageUrl);
  const h = Math.round(width * 0.58);
  return (
    <View style={{ width, backgroundColor: C.card, borderRadius: 16, borderWidth: qty > 0 ? 2 : 1, borderColor: qty > 0 ? C.forest : C.line, overflow: 'hidden', opacity: off ? 0.5 : 1 }}>
      <Pressable onPress={off ? undefined : onAdd}>
        {uri
          ? <Image source={{ uri }} style={{ width: '100%', height: h, backgroundColor: C.forestSoft }} resizeMode="cover" />
          : <View style={{ width: '100%', height: h, backgroundColor: C.forestSoft, alignItems: 'center', justifyContent: 'center' }}><Feather name="coffee" size={28} color={C.forest} /></View>}
        <Text numberOfLines={2} style={{ paddingHorizontal: 12, paddingTop: 10, fontSize: 15, fontWeight: '600', color: C.ink, minHeight: 48 }}>{nm(p)}</Text>
      </Pressable>
      <View style={{ paddingHorizontal: 12, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{inr(priceFor(p, type), { short: true })}</Text>
        {off ? <Text style={{ color: C.soft, fontSize: 12 }}>{p.status === 'SOLD_OUT' ? 'Sold out' : 'Not available'}</Text>
          : qty === 0 ? <Pressable onPress={onAdd} accessibilityLabel={`Add ${p.name}`} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.forestSoft, alignItems: 'center', justifyContent: 'center' }}><Feather name="plus" size={20} color={C.forest} /></Pressable>
          : <Stepper qty={qty} onChange={onSet} size={34} />}
      </View>
    </View>
  );
}

function CartPanel({ totals, count, needsTable, busy, error, onConfirm, canPay, onNote, tables, parcel, discounts, useTables }: {
  totals: ReturnType<typeof totalsFor>; count: number; needsTable: boolean; busy: boolean; error: unknown; onConfirm: (pay?: PayChoice) => void; canPay: boolean; onNote: (id: string) => void;
  tables: { _id: string; label: string; activeOrderId?: string | null }[]; parcel: boolean; discounts: boolean; useTables: boolean;
}) {
  const nm = useLocalName();
  const cart = useCart();
  const [more, setMore] = useState(false);
  const [method, setMethod] = useState<'CASH' | 'UPI'>('CASH');
  const [given, setGiven] = useState('');
  const change = method === 'CASH' && given ? toPaise(given) - totals.total : null;
  const short = change !== null && change < 0;
  const quick = [totals.total, Math.ceil(totals.total / 5000) * 5000, Math.ceil(totals.total / 10000) * 10000, 50000].filter((v, i, a) => v >= totals.total && a.indexOf(v) === i).slice(0, 4);
  const types: { value: OrderType; label: string }[] = [{ value: 'DINE_IN', label: 'Eat here' }, { value: 'TAKEAWAY', label: 'Takeaway' }, ...(parcel ? [{ value: 'PARCEL' as OrderType, label: 'Parcel' }] : [])];

  return (
    <View style={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', backgroundColor: '#e9e7de', borderRadius: 14, padding: 4 }}>
        {types.map((t) => (
          <Pressable key={t.value} onPress={() => cart.setType(t.value)} style={{ flex: 1, minHeight: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: cart.type === t.value ? C.card : 'transparent' }}>
            <Text style={{ fontWeight: cart.type === t.value ? '700' : '500', color: cart.type === t.value ? C.forest : C.soft }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {cart.type === 'DINE_IN' && useTables && (
        <View style={{ gap: 6 }}>
          <Text style={{ color: C.soft, fontWeight: '600' }}>Choose a table</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {tables.map((tb) => {
              const taken = !!tb.activeOrderId;
              const sel = cart.tableId === tb._id;
              return (
                <Pressable key={tb._id} disabled={taken} onPress={() => cart.setTable(sel ? null : tb._id)} accessibilityLabel={`Table ${tb.label} ${taken ? 'busy' : 'free'}`}
                  style={{ width: 52, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: sel ? C.forest : taken ? '#e5cf9f' : C.line, backgroundColor: sel ? C.forest : taken ? C.goldSoft : '#fff', opacity: taken ? 0.7 : 1 }}>
                  <Text style={{ fontSize: 17, fontWeight: '800', color: sel ? '#fff' : taken ? '#8a5a0b' : C.ink, textDecorationLine: taken ? 'line-through' : 'none' }}>{tb.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {needsTable && count > 0 ? <Text style={{ color: '#8a5a0b', fontWeight: '600' }}>Choose a table</Text> : null}
        </View>
      )}

      <View>
        {cart.lines.length === 0 ? (
          <Empty title="Your order is empty" hint="Tap a food to add it" />
        ) : cart.lines.map((l, i) => (
          <View key={l.productId} style={{ paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderColor: C.line, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: C.ink, fontSize: 16 }}>{nm(l)}</Text>
                <Text style={{ color: C.soft }}>{inr(l.pricePaise, { short: true })} each</Text>
                {l.note ? <Text style={{ color: '#8a5a0b', marginTop: 2 }}>{l.note}</Text> : null}
              </View>
              <Text style={{ fontWeight: '700', color: C.ink, fontSize: 16 }}>{inr(l.pricePaise * l.qty, { short: true })}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Stepper qty={l.qty} onChange={(n) => cart.setQty(l.productId, n)} size={40} />
              <Pressable onPress={() => cart.setQty(l.productId, 0)} accessibilityLabel="Delete item" style={{ width: 40, height: 40, borderRadius: 11, backgroundColor: C.badSoft, alignItems: 'center', justifyContent: 'center' }}><Feather name="trash-2" size={17} color={C.bad} /></Pressable>
              <Pressable onPress={() => onNote(l.productId)} style={{ marginLeft: 'auto', minHeight: 40, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: l.note ? C.goldLine : C.line, backgroundColor: l.note ? C.goldSoft : '#fff', justifyContent: 'center' }}><Text style={{ color: l.note ? '#8a5a0b' : C.soft }}>{l.note ? 'Edit note' : 'Add note'}</Text></Pressable>
            </View>
          </View>
        ))}
      </View>

      {cart.lines.length > 0 && (
        <>
          <Pressable onPress={() => setMore(!more)} style={{ minHeight: 36, justifyContent: 'center' }}><Text style={{ color: C.forest, fontWeight: '600', textDecorationLine: 'underline' }}>{more ? '\u2212' : '+'} Customer name (optional)</Text></Pressable>
          {more && (
            <View style={{ gap: 8 }}>
              <Input placeholder="Customer name (optional)" value={cart.customerName} onChangeText={(v) => cart.setCustomer(v, cart.customerPhone)} autoCapitalize="words" />
              <Input placeholder="Phone (optional)" keyboardType="phone-pad" value={cart.customerPhone} onChangeText={(v) => cart.setCustomer(cart.customerName, v)} />
            </View>
          )}
          {discounts && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <Text style={{ fontWeight: '600', color: C.ink }}>Discount ({'\u20b9'})</Text>
              <TextInput keyboardType="decimal-pad" value={cart.discountPaise ? String(cart.discountPaise / 100) : ''} onChangeText={(v) => cart.setDiscount(Math.max(0, Math.round(Number(v || 0) * 100)))}
                style={{ width: 120, minHeight: 44, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, textAlign: 'right', fontSize: 16, backgroundColor: '#fff', color: C.ink }} />
            </View>
          )}
          <View style={{ borderTopWidth: 1, borderColor: C.line, paddingTop: 12, gap: 6 }}>
            <Row k="Subtotal" v={inr(totals.subtotal)} />
            {totals.discount > 0 && <Row k="Discount" v={`\u2212${inr(totals.discount)}`} />}
            {totals.tax > 0 && <Row k={`Tax ${totals.taxBp / 100}%${totals.taxMode === 'INCLUSIVE' ? ' (incl.)' : ''}`} v={inr(totals.tax)} />}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: C.ink }}>Total</Text>
              <Text style={{ fontSize: 30, fontWeight: '800', color: C.forest, letterSpacing: -0.5 }}>{inr(totals.total)}</Text>
            </View>
          </View>

          {canPay && (
            <View style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>Payment</Text>
                <View style={{ flexDirection: 'row', backgroundColor: '#e9e7de', borderRadius: 12, padding: 3, width: 160 }}>
                  {(['CASH', 'UPI'] as const).map((m) => (
                    <Pressable key={m} onPress={() => setMethod(m)} style={{ flex: 1, minHeight: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: method === m ? C.card : 'transparent' }}>
                      <Text style={{ fontWeight: method === m ? '700' : '500', color: method === m ? C.forest : C.soft }}>{m === 'CASH' ? 'Cash' : 'UPI'}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              {method === 'CASH' && (
                <>
                  <Input label="Amount received" keyboardType="decimal-pad" value={given} onChangeText={setGiven} placeholder={String(totals.total / 100)} style={{ fontSize: 22, fontWeight: '700', minHeight: 52 }} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {quick.map((v) => <Chip key={v} small label={inr(v, { short: true })} active={given === String(v / 100)} onPress={() => setGiven(String(v / 100))} />)}
                  </View>
                  {change !== null && (change >= 0
                    ? <View style={{ backgroundColor: C.forestSoft, borderRadius: 10, padding: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ color: C.forest, fontWeight: '600' }}>Change to give</Text><Text style={{ color: C.forest, fontWeight: '800', fontSize: 20 }}>{inr(change)}</Text></View>
                    : <View style={{ backgroundColor: C.badSoft, borderRadius: 10, padding: 10 }}><Text style={{ color: C.bad, fontWeight: '600' }}>Short by {inr(-change)}</Text></View>)}
                </>
              )}
            </View>
          )}

          <ErrorNote error={error} />
          {canPay ? (
            <>
              <Btn title={`Confirm & pay ${inr(totals.total, { short: true })}`} size="lg" onPress={() => onConfirm({ method, given })} busy={busy} disabled={needsTable || short} />
              <Btn title="Confirm, pay later" variant="soft" onPress={() => onConfirm()} disabled={busy || needsTable} />
            </>
          ) : (
            <Btn title="Confirm Order" size="lg" onPress={() => onConfirm()} busy={busy} disabled={needsTable} />
          )}
          <Btn title="Clear" variant="ghost" size="sm" onPress={() => cart.reset()} disabled={busy} />
        </>
      )}
    </View>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.soft }}>{k}</Text><Text style={{ color: C.ink }}>{v}</Text></View>
);

function NoteSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const cart = useCart();
  const line = cart.lines.find((l) => l.productId === id);
  const [v, setV] = useState('');
  const [seen, setSeen] = useState<string | null>(null);
  if (id !== seen) { setSeen(id); setV(line?.note ?? ''); } // load the existing note each time the sheet opens
  const ideas = ['Less spicy', 'No onion', 'Extra spicy', 'Less oil', 'Pack separately'];
  return (
    <Sheet open={!!id} onClose={onClose} title="Add note">
      <Text style={{ fontWeight: '600', color: C.ink }}>{line?.name}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{ideas.map((n) => <Chip key={n} label={n} onPress={() => setV(n)} />)}</View>
      <Input value={v} onChangeText={setV} maxLength={80} placeholder="Add note" autoCapitalize="sentences" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn title="Clear" variant="ghost" style={{ flex: 1 }} onPress={() => { if (id) cart.setNote(id, ''); onClose(); }} />
        <Btn title="Save" style={{ flex: 1 }} onPress={() => { if (id) cart.setNote(id, v.trim()); onClose(); }} />
      </View>
    </Sheet>
  );
}
