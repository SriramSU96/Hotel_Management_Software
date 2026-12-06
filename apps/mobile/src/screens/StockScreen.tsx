import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, inr, toPaise } from '../lib/format';
import { includesText, usePaged } from '../lib/paging';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Chip, Chips, Empty, ErrorNote, Input, Pager, Screen, SearchBox, Sheet, Skeleton } from '../components/ui';
import { DataTable, type Column, type Sort } from '../components/DataTable';

interface Ingredient { _id: string; name: string; nameTa?: string; baseUnit: string; qty: number; reorderLevel: number; low: boolean }
type Kind = 'in' | 'count' | 'waste' | 'adjust';
const UNITS = ['pcs', 'kg', 'g', 'L', 'ml', 'packet', 'box'];
const unitsFor = (base: string) => (['kg', 'g'].includes(base) ? ['kg', 'g'] : ['L', 'ml'].includes(base) ? ['L', 'ml'] : [base]);
const WASTE = [['SPOILAGE', 'Spoilage'], ['OVER_PREPARATION', 'Over-prepared'], ['UNSOLD_FOOD', 'Unsold'], ['PREPARATION_ERROR', 'Prep error'], ['CUSTOMER_RETURN', 'Returned'], ['OTHER', 'Other']] as const;
const num = (s: string) => { const n = Number(s); return Number.isFinite(n) ? n : NaN; };

export default function StockScreen() {
  const { can } = useAuth();
  const [tab, setTab] = useState<'stock' | 'ledger' | 'purchases'>('stock');
  const [adding, setAdding] = useState(false);
  const items = useQuery({ queryKey: ['ingredients'], queryFn: () => api<{ ingredients: Ingredient[] }>('/stock/ingredients').then((r) => r.ingredients) });
  const low = (items.data ?? []).filter((i) => i.low).length;
  const tabs = [{ value: 'stock' as const, label: 'Stock' }, { value: 'ledger' as const, label: 'Ledger' }, ...(can('purchases.manage') ? [{ value: 'purchases' as const, label: 'Purchases' }] : [])];

  return (
    <Screen title="Stock" sub={items.data ? `${items.data.length} items \u00b7 ${low} need refilling` : undefined} action={can('stock.edit') ? <Btn title="+ Add item" size="sm" onPress={() => setAdding(true)} /> : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Chips value={tab} onChange={setTab} options={tabs} />
        {tab === 'stock' && <StockTab items={items.data ?? []} loading={items.isLoading} error={items.error} canEdit={can('stock.edit') || can('waste.record')} />}
        {tab === 'ledger' && <LedgerTab />}
        {tab === 'purchases' && <PurchasesTab ingredients={items.data ?? []} />}
      </ScrollView>
      {adding && <AddItemSheet onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function StockTab({ items, loading, error, canEdit }: { items: Ingredient[]; loading: boolean; error: unknown; canEdit: boolean }) {
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'ALL' | 'LOW'>('ALL');
  const [sort, setSort] = useState<Sort>({ key: 'name', dir: 'asc' });
  const [move, setMove] = useState<{ ing: Ingredient; kind: Kind } | null>(null);
  const rows = useMemo(() => {
    const d = sort.dir === 'asc' ? 1 : -1;
    return items.filter((i) => (show === 'ALL' || i.low) && includesText([i.name, i.nameTa], search)).sort((a, b) => (sort.key === 'qty' ? a.qty - b.qty : a.name.localeCompare(b.name)) * d);
  }, [items, search, show, sort]);
  const paged = usePaged(rows, 10);
  const dirty = !!search || show !== 'ALL';
  const reset = () => { setSearch(''); setShow('ALL'); paged.resetPage(); };

  const level = (i: Ingredient) => {
    const max = Math.max(i.reorderLevel * 3, i.qty, 1);
    const pct = Math.min(100, Math.round((i.qty / max) * 100));
    return { pct, col: i.qty <= 0 ? C.bad : i.low ? C.gold : C.ok };
  };
  const status = (i: Ingredient) => (i.qty <= 0 ? <Badge text="Out" tone="bad" /> : i.low ? <Badge text="Low" tone="warn" /> : <Badge text="In stock" tone="ok" />);
  const bar = (i: Ingredient) => { const l = level(i); return <View style={{ height: 8, borderRadius: 4, backgroundColor: '#ece9df', overflow: 'hidden', alignSelf: 'stretch' }}><View style={{ width: `${l.pct}%` as `${number}%`, height: 8, borderRadius: 4, backgroundColor: l.col }} /></View>; };
  const buttons = (i: Ingredient) => canEdit ? (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      <Btn title="Stock in" size="sm" variant="soft" onPress={() => setMove({ ing: i, kind: 'in' })} />
      <Btn title="Count" size="sm" variant="ghost" onPress={() => setMove({ ing: i, kind: 'count' })} />
      <Btn title="Waste" size="sm" variant="ghost" onPress={() => setMove({ ing: i, kind: 'waste' })} />
    </View>
  ) : null;

  const columns: Column<Ingredient>[] = [
    { key: 'name', header: 'Item', sortable: true, firstDir: 'asc', cell: (i) => <Text style={{ fontWeight: '700', color: C.ink }}>{i.name}</Text> },
    { key: 'qty', header: 'In stock', width: 230, sortable: true, firstDir: 'asc', cell: (i) => <View style={{ alignSelf: 'stretch', gap: 6 }}><Text style={{ fontWeight: '700', color: i.low ? C.gold : C.ink }}>{i.qty} {i.baseUnit}</Text>{bar(i)}</View> },
    { key: 'reorder', header: 'Reorder at', width: 110, cell: (i) => <Text style={{ color: C.soft }}>{i.reorderLevel} {i.baseUnit}</Text> },
    { key: 'status', header: 'Status', width: 110, cell: status },
    { key: 'actions', header: '', width: 270, align: 'right', cell: (i) => buttons(i) ?? <Text /> },
  ];
  const card = (i: Ingredient) => (
    <View style={{ padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontWeight: '700', fontSize: 16, color: C.ink }}>{i.name}</Text>{status(i)}</View>
      <Text style={{ fontSize: 22, fontWeight: '700', color: i.low ? C.gold : C.ink }}>{i.qty} <Text style={{ fontSize: 14, color: C.soft, fontWeight: '500' }}>{i.baseUnit} {'\u00b7'} reorder at {i.reorderLevel}</Text></Text>
      {bar(i)}
      {buttons(i)}
    </View>
  );

  return (
    <>
      <Card style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Item name" /></View>
        <Chips<'ALL' | 'LOW'> value={show} onChange={(v) => { setShow(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'All' }, { value: 'LOW', label: 'Low stock' }]} />
      </Card>
      {error ? <ErrorNote error={error} /> : (
        <DataTable columns={columns} rows={paged.slice} rowKey={(i) => i._id} sort={sort} onSort={(s) => { setSort(s); paged.resetPage(); }} renderCard={card} loading={loading}
          empty={<Card><Empty title={dirty ? 'No items match' : 'No stock items yet'} hint={dirty ? undefined : 'Add your first item with + Add item.'} />{dirty ? <View style={{ alignItems: 'center', paddingBottom: 16 }}><Btn title="Reset filters" variant="soft" onPress={reset} /></View> : null}</Card>}
          footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
      )}
      {move && <MoveSheet ing={move.ing} kind={move.kind} onClose={() => setMove(null)} />}
    </>
  );
}

function MoveSheet({ ing, kind: k0, onClose }: { ing: Ingredient; kind: Kind; onClose: () => void }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<Kind>(k0);
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState(ing.baseUnit);
  const [reason, setReason] = useState('');
  const [cost, setCost] = useState('');
  const [waste, setWaste] = useState<string>('SPOILAGE');
  const [dir, setDir] = useState<'IN' | 'OUT'>('OUT');
  const q = num(qty);
  const ok = Number.isFinite(q) && (kind === 'count' ? q >= 0 && qty !== '' : q > 0) && (kind !== 'adjust' || reason.trim().length >= 2);

  const save = useMutation({
    mutationFn: () => {
      const base = { ingredientId: ing._id, qty: q, unit, reason: reason.trim() || undefined };
      if (kind === 'in') return api('/stock/receive', { body: { ...base, costPaise: cost ? toPaise(cost) : undefined } });
      if (kind === 'count') return api('/stock/count', { body: base });
      if (kind === 'waste') return api('/stock/waste', { body: { ...base, wasteReason: waste } });
      return api('/stock/adjust', { body: { ...base, direction: dir, reason: reason.trim() } });
    },
    onSuccess: () => { toast.ok('Stock updated'); qc.invalidateQueries({ queryKey: ['ingredients'] }); qc.invalidateQueries({ queryKey: ['ledger'] }); qc.invalidateQueries({ queryKey: ['summary'] }); onClose(); },
    onError: (e) => toast.error(errText(e)),
  });

  return (
    <Sheet open onClose={onClose} title={ing.name}>
      <Text style={{ color: C.soft }}>Now in stock: <Text style={{ color: C.ink, fontWeight: '700' }}>{ing.qty} {ing.baseUnit}</Text></Text>
      <Chips<Kind> value={kind} onChange={setKind} options={[{ value: 'in', label: 'Stock in' }, { value: 'count', label: 'Count' }, { value: 'waste', label: 'Waste' }, { value: 'adjust', label: 'Adjust' }]} />
      <Input label={kind === 'count' ? 'Counted quantity' : 'Quantity'} keyboardType="decimal-pad" value={qty} onChangeText={setQty} style={{ fontSize: 22, minHeight: 52 }} />
      {unitsFor(ing.baseUnit).length > 1 && <Chips value={unit} onChange={setUnit} options={unitsFor(ing.baseUnit).map((u) => ({ value: u, label: u }))} />}
      {kind === 'in' && <Input label="Cost in rupees (optional)" keyboardType="decimal-pad" value={cost} onChangeText={setCost} />}
      {kind === 'waste' && <Chips value={waste} onChange={setWaste} options={WASTE.map(([v, l]) => ({ value: v, label: l }))} />}
      {kind === 'adjust' && <Chips<'IN' | 'OUT'> value={dir} onChange={setDir} options={[{ value: 'IN', label: 'Add (+)' }, { value: 'OUT', label: 'Remove (\u2212)' }]} />}
      <Input label={kind === 'adjust' ? 'Reason (required)' : 'Note (optional)'} value={reason} onChangeText={setReason} autoCapitalize="sentences" />
      <ErrorNote error={save.error} />
      <Btn title="Save" size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={!ok} />
    </Sheet>
  );
}

function AddItemSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('kg');
  const [reorder, setReorder] = useState('');
  const save = useMutation({
    mutationFn: () => api('/stock/ingredients', { body: { name: name.trim(), baseUnit: unit, reorderLevel: reorder ? num(reorder) : 0 } }),
    onSuccess: () => { toast.ok('Item added'); qc.invalidateQueries({ queryKey: ['ingredients'] }); onClose(); },
    onError: (e) => toast.error(errText(e)),
  });
  return (
    <Sheet open onClose={onClose} title="Add stock item">
      <Input label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Counted in</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{UNITS.map((u) => <Chip key={u} label={u} active={unit === u} onPress={() => setUnit(u)} />)}</View>
      <Input label="Reorder when below" keyboardType="decimal-pad" value={reorder} onChangeText={setReorder} />
      <ErrorNote error={save.error} />
      <Btn title="Add item" size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={name.trim().length < 1 || !Number.isFinite(num(reorder || '0'))} />
    </Sheet>
  );
}

function LedgerTab() {
  const q = useQuery({ queryKey: ['ledger'], queryFn: () => api<{ movements: any[] }>('/stock/movements?limit=300') });
  const [search, setSearch] = useState('');
  const [type, setType] = useState('ALL');
  const [sort, setSort] = useState<Sort>({ key: 'createdAt', dir: 'desc' });
  const rows = useMemo(() => {
    const d = sort.dir === 'asc' ? 1 : -1;
    return (q.data?.movements ?? []).filter((m) => (type === 'ALL' || m.type === type) && includesText([m.ingredientId?.name, m.reason, m.byName], search))
      .sort((a, b) => (sort.key === 'item' ? String(a.ingredientId?.name ?? '').localeCompare(String(b.ingredientId?.name ?? '')) : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * d);
  }, [q.data, search, type, sort]);
  const paged = usePaged(rows, 25);
  const reason = (m: any) => (m.wasteReason ? `${String(m.wasteReason).toLowerCase().replace('_', ' ')}${m.reason ? ` - ${m.reason}` : ''}` : m.reason ?? '');
  const change = (m: any) => <Text style={{ fontWeight: '700', color: m.deltaBase < 0 ? C.bad : C.forest }}>{m.deltaBase > 0 ? '+' : ''}{m.deltaBase} {m.ingredientId?.baseUnit}</Text>;

  const columns: Column<any>[] = [
    { key: 'createdAt', header: 'When', width: 150, sortable: true, cell: (m) => <Text style={{ color: C.soft }}>{fmtDateTime(m.createdAt)}</Text> },
    { key: 'item', header: 'Item', width: 170, sortable: true, firstDir: 'asc', cell: (m) => <Text style={{ fontWeight: '600', color: C.ink }}>{m.ingredientId?.name}</Text> },
    { key: 'type', header: 'Type', width: 100, cell: (m) => <Text style={{ color: C.ink }}>{m.type}</Text> },
    { key: 'change', header: 'Change', width: 130, cell: change },
    { key: 'balance', header: 'Balance', width: 90, cell: (m) => <Text style={{ color: C.ink }}>{m.balanceAfter}</Text> },
    { key: 'reason', header: 'Reason', cell: (m) => <Text numberOfLines={1} style={{ color: C.soft }}>{reason(m) || '\u2013'}</Text> },
    { key: 'by', header: 'By', width: 120, cell: (m) => <Text style={{ color: C.soft }}>{m.byName}</Text> },
  ];
  const card = (m: any) => (
    <View style={{ padding: 14, gap: 3 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '700', color: C.ink }}>{m.ingredientId?.name}</Text>{change(m)}</View>
      <Text style={{ color: C.soft }}>{m.type} {'\u00b7'} balance {m.balanceAfter}{reason(m) ? ` \u00b7 ${reason(m)}` : ''}</Text>
      <Text style={{ color: C.soft, fontSize: 12 }}>{fmtDateTime(m.createdAt)} {'\u00b7'} {m.byName}</Text>
    </View>
  );
  return (
    <>
      <Card style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Item, reason, person" /></View>
        <Chips scroll value={type} onChange={(v) => { setType(v); paged.resetPage(); }} options={['ALL', 'PURCHASE', 'ADJUST', 'COUNT', 'WASTE', 'OPENING'].map((v) => ({ value: v, label: v === 'ALL' ? 'All' : v.charAt(0) + v.slice(1).toLowerCase() }))} />
      </Card>
      {q.error ? <ErrorNote error={q.error} /> : (
        <DataTable columns={columns} rows={paged.slice} rowKey={(m) => m._id} sort={sort} onSort={(s) => { setSort(s); paged.resetPage(); }} renderCard={card} loading={q.isLoading}
          empty={<Card><Empty title="No stock movements yet" hint="Every change shows here with who, when and why." /></Card>}
          footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
      )}
    </>
  );
}

/** Receive stock against a supplier bill: pick the supplier, enter the invoice number, add each item with quantity and cost. */
function ReceiveSheet({ ingredients, onClose }: { ingredients: Ingredient[]; onClose: () => void }) {
  const qc = useQueryClient();
  const sup = useQuery({ queryKey: ['suppliers'], queryFn: () => api<{ suppliers: { _id: string; name: string }[] }>('/stock/suppliers').then((r) => r.suppliers) });
  const [supplierId, setSupplierId] = useState('');
  const [newSup, setNewSup] = useState('');
  const [invoice, setInvoice] = useState('');
  const [lines, setLines] = useState<{ ing: Ingredient; qty: number; unit: string; costPaise: number }[]>([]);
  const [ing, setIng] = useState<Ingredient | null>(null);
  const [find, setFind] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('');
  const [cost, setCost] = useState('');
  const total = lines.reduce((a, l) => a + l.costPaise, 0);
  const addLine = () => {
    if (!ing || !(num(qty) > 0)) return;
    setLines([...lines, { ing, qty: num(qty), unit, costPaise: cost ? toPaise(cost) : 0 }]);
    setIng(null); setQty(''); setCost(''); setFind('');
  };
  const save = useMutation({
    mutationFn: async () => {
      let sid: string | undefined = supplierId || undefined;
      if (newSup.trim()) sid = (await api<{ supplier: { _id: string } }>('/stock/suppliers', { body: { name: newSup.trim() } })).supplier._id;
      await api('/stock/purchases', { body: { supplierId: sid, invoiceRef: invoice.trim() || undefined, items: lines.map((l) => ({ ingredientId: l.ing._id, qty: l.qty, unit: l.unit, costPaise: l.costPaise })) } });
    },
    onSuccess: () => { toast.ok('Stock received'); for (const k of ['purchases', 'ingredients', 'ledger', 'suppliers']) qc.invalidateQueries({ queryKey: [k] }); onClose(); },
    onError: (e) => toast.error(errText(e)),
  });
  const matches = ingredients.filter((i) => includesText([i.name, i.nameTa], find)).slice(0, 8);
  return (
    <Sheet open onClose={onClose} title="Receive stock" wide>
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Supplier</Text>
      <Chips scroll value={supplierId} onChange={(v) => { setSupplierId(v); setNewSup(''); }} options={[{ value: '', label: 'No supplier' }, ...(sup.data ?? []).map((s) => ({ value: s._id, label: s.name }))]} />
      <Input label="Or a new supplier" value={newSup} onChangeText={(v) => { setNewSup(v); if (v) setSupplierId(''); }} autoCapitalize="words" />
      <Input label="Invoice number (optional)" value={invoice} onChangeText={setInvoice} autoCapitalize="characters" />

      <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, gap: 10 }}>
        <Text style={{ fontWeight: '700', color: C.ink }}>Add an item from the bill</Text>
        {!ing ? (
          <>
            <SearchBox value={find} onChange={setFind} placeholder="Search item" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{matches.map((i) => <Chip key={i._id} label={i.name} onPress={() => { setIng(i); setUnit(i.baseUnit); }} />)}</View>
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={{ fontWeight: '700', fontSize: 16, color: C.ink }}>{ing.name}</Text><Btn title="Change" size="sm" variant="ghost" onPress={() => setIng(null)} /></View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Input label="Quantity" keyboardType="decimal-pad" value={qty} onChangeText={setQty} /></View>
              <View style={{ flex: 1 }}><Input label={'Cost for this line (\u20b9)'} keyboardType="decimal-pad" value={cost} onChangeText={setCost} /></View>
            </View>
            {unitsFor(ing.baseUnit).length > 1 && <Chips value={unit} onChange={setUnit} options={unitsFor(ing.baseUnit).map((u) => ({ value: u, label: u }))} />}
            <Btn title="Add to bill" variant="soft" onPress={addLine} disabled={!(num(qty) > 0)} />
          </>
        )}
      </View>

      {lines.length > 0 && (
        <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12 }}>
          {lines.map((l, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: i === 0 ? 0 : 1, borderColor: C.line }}>
              <Text style={{ flex: 1, color: C.ink }}><Text style={{ fontWeight: '800' }}>{l.qty} {l.unit}</Text> {l.ing.name}</Text>
              <Text style={{ fontWeight: '700', color: C.ink }}>{inr(l.costPaise, { short: true })}</Text>
              <Btn title={'\u2715'} size="sm" variant="ghost" onPress={() => setLines(lines.filter((_, k) => k !== i))} />
            </View>
          ))}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 12, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.headBg }}><Text style={{ fontWeight: '700', color: C.ink }}>Bill total</Text><Text style={{ fontWeight: '800', fontSize: 18, color: C.forest }}>{inr(total)}</Text></View>
        </View>
      )}
      <ErrorNote error={save.error} />
      <Btn title="Receive stock" size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={lines.length === 0} />
    </Sheet>
  );
}

function PurchasesTab({ ingredients }: { ingredients: Ingredient[] }) {
  const [receiving, setReceiving] = useState(false);
  const q = useQuery({ queryKey: ['purchases'], queryFn: () => api<{ purchases: any[] }>('/stock/purchases') });
  const [search, setSearch] = useState('');
  const rows = useMemo(() => (q.data?.purchases ?? []).filter((p) => includesText([p.supplierId?.name, p.invoiceRef, ...(p.items ?? []).map((i: any) => i.name)], search)), [q.data, search]);
  const paged = usePaged(rows, 10);
  const items = (p: any) => (p.items ?? []).map((i: any) => `${i.name} ${i.qty}${i.unit}`).join(', ');
  const columns: Column<any>[] = [
    { key: 'date', header: 'Date', width: 150, cell: (p) => <Text style={{ color: C.soft }}>{fmtDateTime(p.createdAt)}</Text> },
    { key: 'supplier', header: 'Supplier', width: 180, cell: (p) => <Text style={{ fontWeight: '600', color: C.ink }}>{p.supplierId?.name ?? 'No supplier'}</Text> },
    { key: 'invoice', header: 'Invoice', width: 130, cell: (p) => <Text style={{ color: C.ink }}>{p.invoiceRef || '\u2013'}</Text> },
    { key: 'items', header: 'Items', cell: (p) => <Text numberOfLines={1} style={{ color: C.soft }}>{items(p)}</Text> },
    { key: 'total', header: 'Total', width: 120, align: 'right', cell: (p) => <Text style={{ fontWeight: '700', color: C.ink }}>{inr(p.totalPaise)}</Text> },
  ];
  const card = (p: any) => (
    <View style={{ padding: 14, gap: 3 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontWeight: '700', color: C.ink }}>{p.supplierId?.name ?? 'No supplier'}{p.invoiceRef ? ` \u00b7 ${p.invoiceRef}` : ''}</Text><Text style={{ fontWeight: '700', color: C.ink }}>{inr(p.totalPaise)}</Text></View>
      <Text style={{ color: C.soft }}>{fmtDateTime(p.createdAt)} {'\u00b7'} {items(p)}</Text>
    </View>
  );
  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}><Btn title="+ Receive stock" onPress={() => setReceiving(true)} /></View>
      {receiving && <ReceiveSheet ingredients={ingredients} onClose={() => setReceiving(false)} />}
      <Card style={{ padding: 12 }}><View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Supplier, invoice, item" /></View></Card>
      {q.error ? <ErrorNote error={q.error} /> : q.isLoading ? <Skeleton height={120} /> : (
        <DataTable columns={columns} rows={paged.slice} rowKey={(p) => p._id} renderCard={card}
          empty={<Card><Empty title="No purchases yet" hint="Tap + Receive stock when a supplier delivers." /></Card>}
          footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
      )}
    </>
  );
}
