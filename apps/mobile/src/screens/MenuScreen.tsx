import { useMemo, useState } from 'react';
import { Image, Platform, ScrollView, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Feather } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, assetUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { inr, toPaise } from '../lib/format';
import { includesText, usePaged } from '../lib/paging';
import { type Category, type Product } from '../lib/queries';
import { errText, toast } from '../lib/toast';
import { C } from '../theme';
import { Badge, Btn, Card, Chip, Chips, Empty, ErrorNote, Input, Pager, Screen, SearchBox, Sheet } from '../components/ui';
import { DataTable, type Column, type Sort } from '../components/DataTable';

type Status = 'AVAILABLE' | 'UNAVAILABLE' | 'SOLD_OUT';
const STATUS: { value: Status; label: string }[] = [{ value: 'AVAILABLE', label: 'Available' }, { value: 'SOLD_OUT', label: 'Sold out' }, { value: 'UNAVAILABLE', label: 'Unavailable' }];
const stLabel = (s: string) => STATUS.find((x) => x.value === s)?.label ?? s;
const rupees = (p?: number | null) => (typeof p === 'number' ? String(p / 100) : '');

export default function MenuScreen() {
  const { can } = useAuth();
  const [tab, setTab] = useState<'products' | 'categories'>('products');
  const [edit, setEdit] = useState<Partial<Product> | null>(null);
  const cats = useQuery({ queryKey: ['categories'], queryFn: () => api<{ categories: Category[] }>('/categories').then((r) => r.categories) });
  return (
    <Screen title="Menu & prices" action={tab === 'products' && can('price.edit') ? <Btn title="+ Add food" size="sm" onPress={() => setEdit({})} /> : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Chips value={tab} onChange={setTab} options={[{ value: 'products', label: 'Products' }, { value: 'categories', label: 'Categories' }]} />
        {tab === 'products' ? <Products cats={cats.data ?? []} onEdit={setEdit} /> : <Categories cats={cats.data ?? []} loading={cats.isLoading} />}
      </ScrollView>
      {edit && <ProductSheet initial={edit} cats={(cats.data ?? []).filter((c) => c.active)} onClose={() => setEdit(null)} />}
    </Screen>
  );
}

function Products({ cats, onEdit }: { cats: Category[]; onEdit: (p: Product) => void }) {
  const q = useQuery({ queryKey: ['products', 'all'], queryFn: () => api<{ products: Product[] }>('/products?all=1').then((r) => r.products) });
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [sort, setSort] = useState<Sort>({ key: 'name', dir: 'asc' });
  const catName = (id: string) => cats.find((c) => c._id === id)?.name ?? '';
  const rows = useMemo(() => {
    const d = sort.dir === 'asc' ? 1 : -1;
    return (q.data ?? []).filter((p) => (cat === 'ALL' || p.categoryId === cat) && (status === 'ALL' || (status === 'HIDDEN' ? !p.active : p.active && p.status === status)) && includesText([p.name, p.nameTa], search))
      .sort((a, b) => (sort.key === 'price' ? a.pricePaise - b.pricePaise : sort.key === 'category' ? catName(a.categoryId).localeCompare(catName(b.categoryId)) : a.name.localeCompare(b.name)) * d);
  }, [q.data, cats, search, cat, status, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const paged = usePaged(rows, 10);
  const dirty = !!search || cat !== 'ALL' || status !== 'ALL';
  const reset = () => { setSearch(''); setCat('ALL'); setStatus('ALL'); paged.resetPage(); };
  const price = (v?: number | null, own?: number) => (typeof v === 'number' ? <Text style={{ fontWeight: '700', color: C.forest }}>{inr(v, { short: true })}</Text> : <Text style={{ color: C.soft }}>{own != null ? inr(own, { short: true }) : '\u2013'}</Text>);
  const badge = (p: Product) => (!p.active ? <Badge text="Hidden" tone="info" /> : <Badge text={stLabel(p.status)} tone={p.status === 'AVAILABLE' ? 'ok' : 'warn'} />);

  const columns: Column<Product>[] = [
    { key: 'name', header: 'Product', sortable: true, firstDir: 'asc', cell: (p) => <Text numberOfLines={1} style={{ fontWeight: '700', color: p.active ? C.ink : C.soft }}>{p.name}</Text> },
    { key: 'category', header: 'Category', width: 130, sortable: true, firstDir: 'asc', cell: (p) => <Text style={{ color: C.soft }}>{catName(p.categoryId)}</Text> },
    { key: 'price', header: 'Eat here', width: 100, align: 'right', sortable: true, cell: (p) => <Text style={{ fontWeight: '700', color: C.forest }}>{inr(p.pricePaise, { short: true })}</Text> },
    { key: 'take', header: 'Takeaway', width: 100, align: 'right', cell: (p) => price(p.takeawayPricePaise, p.pricePaise) },
    { key: 'parcel', header: 'Parcel', width: 100, align: 'right', cell: (p) => price(p.parcelPricePaise, p.pricePaise) },
    { key: 'status', header: 'Status', width: 120, cell: badge },
    { key: 'quick', header: 'Quick', width: 70, align: 'right', cell: (p) => <Feather name="star" size={18} color={p.starred ? C.gold : '#cfcabb'} /> },
    { key: 'actions', header: '', width: 90, align: 'right', cell: (p) => <Btn title="Edit" size="sm" variant="soft" onPress={() => onEdit(p)} /> },
  ];
  const card = (p: Product) => (
    <View style={{ padding: 14, gap: 6, opacity: p.active ? 1 : 0.6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontWeight: '700', fontSize: 16, color: C.ink, flex: 1 }}>{p.name}</Text>{p.starred ? <Feather name="star" size={16} color={C.gold} /> : null}{badge(p)}
      </View>
      <Text style={{ color: C.soft }}>{catName(p.categoryId)}</Text>
      <Text style={{ color: C.ink }}>Eat here <Text style={{ fontWeight: '700', color: C.forest }}>{inr(p.pricePaise, { short: true })}</Text>{typeof p.takeawayPricePaise === 'number' ? `  \u00b7  Takeaway ${inr(p.takeawayPricePaise, { short: true })}` : ''}{typeof p.parcelPricePaise === 'number' ? `  \u00b7  Parcel ${inr(p.parcelPricePaise, { short: true })}` : ''}</Text>
      <Btn title="Edit" size="sm" variant="soft" onPress={() => onEdit(p)} style={{ alignSelf: 'flex-start' }} />
    </View>
  );

  return (
    <>
      <Card style={{ padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row' }}><SearchBox label="Search" value={search} onChange={(v) => { setSearch(v); paged.resetPage(); }} placeholder="Search food" /></View>
        <Chips scroll value={cat} onChange={(v) => { setCat(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'All' }, ...cats.filter((c) => c.active).map((c) => ({ value: c._id, label: c.name }))]} />
        <Chips scroll value={status} onChange={(v) => { setStatus(v); paged.resetPage(); }} options={[{ value: 'ALL', label: 'Any status' }, ...STATUS, { value: 'HIDDEN', label: 'Hidden' }]} />
      </Card>
      {q.error ? <ErrorNote error={q.error} /> : (
        <DataTable columns={columns} rows={paged.slice} rowKey={(p) => p._id} sort={sort} onSort={(s) => { setSort(s); paged.resetPage(); }} onRowPress={onEdit} renderCard={card} loading={q.isLoading}
          empty={<Card><Empty title={dirty ? 'No products match' : 'No products yet'} hint={dirty ? undefined : 'Add your first food with + Add food.'} />{dirty ? <View style={{ alignItems: 'center', paddingBottom: 16 }}><Btn title="Reset filters" variant="soft" onPress={reset} /></View> : null}</Card>}
          footer={<Pager page={paged.page} pageSize={paged.pageSize} total={paged.total} onPage={paged.setPage} onPageSize={paged.setPageSize} />} />
      )}
    </>
  );
}

function ProductSheet({ initial, cats, onClose }: { initial: Partial<Product>; cats: Category[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const isNew = !initial._id;
  const [name, setName] = useState(initial.name ?? '');
  const [nameTa, setNameTa] = useState(initial.nameTa ?? '');
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? cats[0]?._id ?? '');
  const [price, setPrice] = useState(rupees(initial.pricePaise));
  const [take, setTake] = useState(rupees(initial.takeawayPricePaise));
  const [parcel, setParcel] = useState(rupees(initial.parcelPricePaise));
  const [status, setStatus] = useState<Status>(initial.status ?? 'AVAILABLE');
  const [starred, setStarred] = useState(!!initial.starred);
  const [confirmDel, setConfirmDel] = useState(false);
  const canPrice = can('price.edit');
  const done = () => { qc.invalidateQueries({ queryKey: ['products'] }); onClose(); };
  const paise = (s: string) => (s.trim() === '' ? null : toPaise(s));
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!r.canceled && r.assets[0]) setPhoto(r.assets[0]);
  };
  // the server crops the photo square and shrinks it; max 6 MB
  const upload = async (id: string) => {
    if (!photo) return;
    const fd = new FormData();
    const fileName = photo.fileName ?? 'photo.jpg';
    if (Platform.OS === 'web') fd.append('image', await (await fetch(photo.uri)).blob(), fileName);
    else fd.append('image', { uri: photo.uri, name: fileName, type: photo.mimeType ?? 'image/jpeg' } as unknown as Blob);
    await api(`/products/${id}/image`, { form: fd });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (isNew) {
        const r = await api<{ product: { _id: string } }>('/products', { body: { categoryId, name: name.trim(), nameTa: nameTa.trim() || undefined, pricePaise: toPaise(price), takeawayPricePaise: paise(take), parcelPricePaise: paise(parcel), starred, status } });
        await upload(r.product._id);
        return;
      }
      await api(`/products/${initial._id}`, { method: 'PUT', body: { categoryId, name: name.trim(), nameTa: nameTa.trim() || undefined, status } });
      if (canPrice) await api(`/products/${initial._id}/price`, { method: 'PUT', body: { pricePaise: toPaise(price), takeawayPricePaise: paise(take), parcelPricePaise: paise(parcel) } });
      if (starred !== !!initial.starred) await api(`/products/${initial._id}/star`, { method: 'PUT', body: { starred } });
      await upload(initial._id as string);
    },
    onSuccess: () => { toast.ok('Saved'); done(); }, onError: (e) => toast.error(errText(e)),
  });
  const remove = useMutation({
    mutationFn: () => api(`/products/${initial._id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.ok('Food deleted'); done(); }, onError: (e) => toast.error(errText(e)),
  });
  const ok = name.trim().length > 0 && !!categoryId && Number(price) >= 0 && price !== '';

  return (
    <Sheet open onClose={onClose} title={isNew ? 'Add food' : name || 'Edit food'} wide>
      <Input label="Name" value={name} onChangeText={setName} autoCapitalize="words" />
      <Input label="Tamil name (optional)" value={nameTa} onChangeText={setNameTa} />
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Category</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cats.map((c) => <Chip key={c._id} label={c.name} active={categoryId === c._id} onPress={() => setCategoryId(c._id)} />)}</View>
      {canPrice ? (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <View style={{ flexGrow: 1, flexBasis: 120 }}><Input label={'Eat here (\u20b9)'} keyboardType="decimal-pad" value={price} onChangeText={setPrice} /></View>
          <View style={{ flexGrow: 1, flexBasis: 120 }}><Input label="Takeaway (blank = same)" keyboardType="decimal-pad" value={take} onChangeText={setTake} /></View>
          <View style={{ flexGrow: 1, flexBasis: 120 }}><Input label="Parcel (blank = same)" keyboardType="decimal-pad" value={parcel} onChangeText={setParcel} /></View>
        </View>
      ) : <Text style={{ color: C.soft }}>Only an owner or manager can change prices.</Text>}
      <Text style={{ fontSize: 12, fontWeight: '500', color: C.soft }}>Availability</Text>
      <Chips value={status} onChange={setStatus} options={STATUS} />
      <Chip label={starred ? '\u2605 In Quick order' : '\u2606 Add to Quick order'} active={starred} onPress={() => setStarred(!starred)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {(photo?.uri ?? assetUrl(initial.imageUrl)) ? <Image source={{ uri: photo?.uri ?? assetUrl(initial.imageUrl) }} style={{ width: 84, height: 84, borderRadius: 14, backgroundColor: C.forestSoft }} resizeMode="cover" /> : <View style={{ width: 84, height: 84, borderRadius: 14, backgroundColor: C.forestSoft, alignItems: 'center', justifyContent: 'center' }}><Feather name="image" size={28} color={C.forest} /></View>}
        <View style={{ flex: 1, gap: 6 }}><Btn title={photo || initial.imageUrl ? 'Change photo' : 'Add photo'} variant="soft" onPress={pick} /><Text style={{ color: C.soft, fontSize: 12 }}>{photo ? 'The new photo is saved with Save.' : 'JPG, PNG or WebP. It is cropped square.'}</Text></View>
      </View>
      <ErrorNote error={save.error ?? remove.error} />
      <Btn title={isNew ? 'Add food' : 'Save changes'} size="lg" onPress={() => save.mutate()} busy={save.isPending} disabled={!ok || (isNew && !canPrice)} />
      {!isNew && (confirmDel
        ? <View style={{ flexDirection: 'row', gap: 10 }}><Btn title="Keep" variant="ghost" style={{ flex: 1 }} onPress={() => setConfirmDel(false)} /><Btn title="Delete food" variant="danger" style={{ flex: 1 }} onPress={() => remove.mutate()} busy={remove.isPending} /></View>
        : <Btn title="Delete" variant="ghost" onPress={() => setConfirmDel(true)} />)}
    </Sheet>
  );
}

function Categories({ cats, loading }: { cats: Category[]; loading: boolean }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['categories'] });
  const add = useMutation({ mutationFn: () => api('/categories', { body: { name: name.trim() } }), onSuccess: () => { setName(''); toast.ok('Category added'); refresh(); }, onError: (e) => toast.error(errText(e)) });
  const toggle = useMutation({ mutationFn: (c: Category) => api(`/categories/${c._id}`, { method: 'PUT', body: { active: !c.active } }), onSuccess: refresh, onError: (e) => toast.error(errText(e)) });
  return (
    <>
      <Card style={{ padding: 12, flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Input label="New category" value={name} onChangeText={setName} autoCapitalize="words" /></View>
        <Btn title="Add" onPress={() => add.mutate()} busy={add.isPending} disabled={name.trim().length < 1} />
      </Card>
      <Card>
        {loading ? <Empty title="Loading..." /> : cats.length === 0 ? <Empty title="No categories yet" /> : cats.map((c, i) => (
          <View key={c._id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderTopWidth: i === 0 ? 0 : 1, borderColor: C.line, opacity: c.active ? 1 : 0.55 }}>
            <Text style={{ fontWeight: '600', fontSize: 16, color: C.ink }}>{c.name}</Text>
            <Btn title={c.active ? 'Hide' : 'Show'} size="sm" variant="ghost" onPress={() => toggle.mutate(c)} />
          </View>
        ))}
      </Card>
    </>
  );
}
