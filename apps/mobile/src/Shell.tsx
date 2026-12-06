import { useState, type ReactElement } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from './lib/auth';
import { C } from './theme';
import { ToastHost } from './components/ui';
import DashboardScreen from './screens/DashboardScreen';
import PosScreen from './screens/PosScreen';
import OrdersScreen from './screens/OrdersScreen';
import KitchenScreen from './screens/KitchenScreen';
import StockScreen from './screens/StockScreen';
import MoneyScreen from './screens/MoneyScreen';
import MenuScreen from './screens/MenuScreen';
import TablesScreen from './screens/TablesScreen';
import CustomersScreen from './screens/CustomersScreen';
import VerifyScreen from './screens/VerifyScreen';
import PrintsScreen from './screens/PrintsScreen';
import SettingsScreen from './screens/SettingsScreen';
import ReportsScreen from './screens/ReportsScreen';
import MoreScreen, { type MoreEntry } from './screens/MoreScreen';

type Icon = keyof typeof Feather.glyphMap;
interface Item { key: string; label: string; short: string; icon: Icon; hint: string; perm?: string[] }

// Same screens and permissions as the web app.
const MAIN: Item[] = [
  { key: 'dashboard', label: 'Dashboard', short: 'Home', icon: 'home', hint: '', perm: ['reports.view'] },
  { key: 'pos', label: 'New order', short: 'Order', icon: 'plus-circle', hint: '', perm: ['orders.create'] },
  { key: 'orders', label: 'Orders', short: 'Orders', icon: 'file-text', hint: '', perm: ['orders.create', 'reports.view'] },
  { key: 'kitchen', label: 'Kitchen', short: 'Kitchen', icon: 'coffee', hint: '', perm: ['kitchen.view'] },
];
// On a tablet these two have their own side-menu entry; on a phone they live under More.
const WIDE_ONLY: Item[] = [
  { key: 'stock', label: 'Stock', short: 'Stock', icon: 'package', hint: 'Stock levels, ledger, purchases', perm: ['stock.view'] },
  { key: 'money', label: 'Money', short: 'Money', icon: 'credit-card', hint: 'Cash drawer and expenses', perm: ['cash.manage', 'expenses.manage'] },
];
const SUB: Item[] = [
  { key: 'reports', label: 'Reports & export', short: 'Reports', icon: 'bar-chart-2', hint: 'Sales, items, verified bills, CSV export', perm: ['reports.view'] },
  { key: 'verify', label: 'Verify bills', short: 'Verify', icon: 'check-circle', hint: 'Check a digital bill', perm: ['bills.verify'] },
  { key: 'prints', label: 'Print queue', short: 'Prints', icon: 'printer', hint: 'Printer status and waiting prints', perm: ['printers.view'] },
  { key: 'menu', label: 'Menu & prices', short: 'Menu', icon: 'book-open', hint: 'Foods, prices and availability', perm: ['menu.edit'] },
  { key: 'tables', label: 'Tables & QR', short: 'Tables', icon: 'grid', hint: 'Tables and feedback links', perm: ['tables.manage'] },
  { key: 'customers', label: 'Customers', short: 'Customers', icon: 'users', hint: 'Feedback and ratings', perm: ['customers.view'] },
  { key: 'settings', label: 'Settings', short: 'Settings', icon: 'settings', hint: 'Team, restaurant and history', perm: ['users.manage', 'settings.manage', 'audit.view'] },
];
const MORE_ITEM: Item = { key: 'more', label: 'More', short: 'More', icon: 'more-horizontal', hint: '' };

export default function Shell() {
  const { width } = useWindowDimensions();
  const tablet = width >= 700;
  const { user, can } = useAuth();
  const allowed = (i: Item) => !i.perm || i.perm.some(can);
  const main = MAIN.filter(allowed);
  const wideOnly = WIDE_ONLY.filter(allowed);
  const sub = SUB.filter(allowed);
  const [tab, setTab] = useState<string>(() => (can('reports.view') ? 'dashboard' : can('orders.create') ? 'pos' : can('kitchen.view') ? 'kitchen' : 'more'));
  const [open, setOpen] = useState(false); // side menu starts as icons only; the arrow opens it
  const sideW = open ? 220 : 76;

  const nav: Item[] = [...main, ...(tablet ? wideOnly : []), MORE_ITEM];
  const inMore = !nav.some((i) => i.key === tab) || tab === 'more'; // a page that lives under More
  const active = nav.some((i) => i.key === tab) ? tab : 'more';
  const entries: MoreEntry[] = [...(tablet ? [] : wideOnly), ...sub].map(({ key, label, hint, icon }) => ({ key, label, hint, icon }));

  const screens: Record<string, ReactElement> = {
    dashboard: <DashboardScreen />, pos: <PosScreen />, orders: <OrdersScreen />, kitchen: <KitchenScreen />,
    stock: <StockScreen />, money: <MoneyScreen />, verify: <VerifyScreen />, prints: <PrintsScreen />,
    menu: <MenuScreen />, tables: <TablesScreen />, customers: <CustomersScreen />, settings: <SettingsScreen />, reports: <ReportsScreen />,
    more: <MoreScreen entries={entries} onOpen={setTab} />,
  };
  const label = [...MAIN, ...WIDE_ONLY, ...SUB].find((i) => i.key === tab)?.label;

  return (
    <View style={{ flex: 1, flexDirection: tablet ? 'row' : 'column', backgroundColor: C.bg }}>
      {tablet && (
        <View style={{ width: sideW, backgroundColor: C.side, paddingTop: 22, paddingBottom: 18, paddingHorizontal: 12, gap: 4 }}>
          <Text numberOfLines={1} style={{ color: '#fff', fontSize: 24, fontWeight: '700', letterSpacing: open ? 2 : 0, textAlign: open ? 'left' : 'center', paddingHorizontal: open ? 12 : 0 }}>{open ? 'AMMAS' : 'A'}</Text>
          <Text numberOfLines={1} style={{ color: '#a9c2b2', fontSize: 13, paddingHorizontal: 12, height: 26 }}>{open ? `${user?.name ?? ''}` : ''}</Text>
          {nav.map((t) => {
            const on = active === t.key;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: on }}
                style={{ height: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: open ? 'flex-start' : 'center', gap: 12, paddingHorizontal: open ? 12 : 0, backgroundColor: on ? 'rgba(255,255,255,0.14)' : 'transparent' }}>
                <Feather name={t.icon} size={22} color={on ? '#fff' : '#cfe0d6'} />
                {open ? <Text style={{ color: on ? '#fff' : '#cfe0d6', fontSize: 15, fontWeight: on ? '700' : '500' }}>{t.label}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={{ flex: 1 }}>
        {inMore && tab !== 'more' && (
          <Pressable onPress={() => setTab('more')} accessibilityRole="button" accessibilityLabel="Back to More" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, backgroundColor: C.bg }}>
            <Feather name="chevron-left" size={20} color={C.forest} />
            <Text style={{ color: C.forest, fontWeight: '600' }}>More</Text>
            {label ? <Text style={{ color: C.soft }}>{'  /  '}{label}</Text> : null}
          </Pressable>
        )}
        <View style={{ flex: 1 }}>{screens[tab] ?? screens.more}</View>
      </View>

      {/* the arrow sits on the edge of the side menu, inside the screen so it stays tappable on Android */}
      {tablet && (
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityLabel={open ? 'Collapse menu' : 'Expand menu'} hitSlop={8}
          style={{ position: 'absolute', top: 24, left: sideW - 14, width: 28, height: 28, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d9d6cb', alignItems: 'center', justifyContent: 'center', zIndex: 20, elevation: 4 }}>
          <Feather name={open ? 'chevron-left' : 'chevron-right'} size={16} color={C.forest} />
        </Pressable>
      )}

      {!tablet && (
        <View style={{ flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line, paddingTop: 6, paddingBottom: 4 }}>
          {nav.map((t) => {
            const on = active === t.key;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: on }} style={{ flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                <Feather name={t.icon} size={22} color={on ? C.forest : C.soft} />
                <Text style={{ fontSize: 11, fontWeight: on ? '700' : '500', color: on ? C.forest : C.soft }}>{t.short}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <ToastHost />
    </View>
  );
}
