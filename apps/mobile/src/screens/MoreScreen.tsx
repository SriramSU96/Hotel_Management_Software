import { ScrollView, Text, View, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../lib/auth';
import { C } from '../theme';
import { Btn, Card, Screen } from '../components/ui';

export interface MoreEntry { key: string; label: string; hint: string; icon: keyof typeof Feather.glyphMap }

/** The rest of the app: everything that is not on the main menu, plus the signed-in person and sign out. */
export default function MoreScreen({ entries, onOpen }: { entries: MoreEntry[]; onOpen: (key: string) => void }) {
  const { user, serverUrl, logout } = useAuth();
  return (
    <Screen title="More">
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12, maxWidth: 760 }}>
        <Card style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.forest, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 20, fontWeight: '700' }}>{(user?.name ?? '?').charAt(0).toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>{user?.name}</Text>
            <Text style={{ color: C.soft }}>{user?.roleKey} {'\u00b7'} {user?.username}</Text>
            <Text numberOfLines={1} style={{ color: C.soft, fontSize: 12 }}>Server: {serverUrl || 'this site'}</Text>
          </View>
        </Card>

        {entries.length > 0 && (
          <Card style={{ overflow: 'hidden' }}>
            {entries.map((e, i) => (
              <Pressable key={e.key} onPress={() => onOpen(e.key)} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, borderTopWidth: i === 0 ? 0 : 1, borderColor: C.line, backgroundColor: pressed ? '#faf9f5' : C.card })}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.forestSoft, alignItems: 'center', justifyContent: 'center' }}><Feather name={e.icon} size={20} color={C.forest} /></View>
                <View style={{ flex: 1 }}><Text style={{ fontSize: 16, fontWeight: '600', color: C.ink }}>{e.label}</Text><Text style={{ color: C.soft, fontSize: 13 }}>{e.hint}</Text></View>
                <Feather name="chevron-right" size={18} color={C.soft} />
              </Pressable>
            ))}
          </Card>
        )}

        <Btn title="Sign out" variant="ghost" onPress={logout} />
        <Text style={{ color: C.soft, fontSize: 12 }}>To change the server address, sign out and edit it on the sign-in screen. Reports, printing setup and messages are in the web app.</Text>
      </ScrollView>
    </Screen>
  );
}
