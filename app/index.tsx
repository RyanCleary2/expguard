import { router } from 'expo-router';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, onSnapshot, query } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '../components/themed-text';
import { ThemedView } from '../components/themed-view';
import { auth, db } from '../firebase/client';

export default function HomeScreen() {
  const [items, setItems] = useState<any[]>([]);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    const sub = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setUserId(null);
        setItems([]);
        router.replace('/(auth)/login' as any);
      } else {
        setUserId(user.uid);
      }
    });
    return () => sub();
  }, []);
  useEffect(() => {
    if (!userId || !db) return;
    const col = collection(db, 'users', userId, 'items');
    const q = query(col);
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setItems(data);
    });
    return () => unsub();
  }, [userId]);

  const expiringSoon = useMemo(() => {
    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    return items
      .filter((it) => {
        const s = it.expirationDate as string | null;
        if (!s) return false;
        const d = new Date(s);
        if (isNaN(d.getTime())) return false;
        return d.getTime() >= now.getTime() + 24 * 60 * 60 * 1000 && d.getTime() <= weekAhead.getTime();
      })
      .sort((a, b) => new Date(a.expirationDate).getTime() - new Date(b.expirationDate).getTime());
  }, [items]);

  const useOrLose = useMemo(() => {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
    return items
      .filter((it) => {
        const s = it.expirationDate as string | null;
        if (!s) return false;
        const d = new Date(s);
        if (isNaN(d.getTime())) return false;
        return d >= now && d <= tomorrow;
      })
      .sort((a, b) => new Date(a.expirationDate).getTime() - new Date(b.expirationDate).getTime());
  }, [items]);

  const getExpiryStatusColor = (it: any) => {
    const s = it.expirationDate as string | null;
    if (!s) return '#34C759'; // green when no date
    const d = new Date(s);
    if (isNaN(d.getTime())) return '#34C759';
    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    if (d.getTime() < now.getTime() + 1) return '#FF3B30'; // red
    if (d.getTime() + 1 <= weekAhead.getTime()) return '#FFD60A'; // yellow
    return '#34C759'; // green
  };

  const byLocation = useMemo(() => {
    const groups: Record<string, any[]> = {};
    items.forEach((it) => {
      const loc = (it.location || 'Uncategorized') as string;
      if (!groups[loc]) groups[loc] = [];
      groups[loc].push(it);
    });
    return groups;
  }, [items]);
  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Your Items</ThemedText>
      <View style={styles.actions}>
        <Pressable style={[styles.button, styles.primary]} onPress={() => router.push('/(scan)/scanner' as any)}>
          <ThemedText style={styles.buttonText}>Open Scanner</ThemedText>
        </Pressable>
        <Pressable style={[styles.button, styles.secondary]} onPress={() => router.push('/(scan)/manual-entry' as any)}>
          <ThemedText style={styles.buttonText}>Manual Entry</ThemedText>
        </Pressable>
        <Pressable style={[styles.button, styles.recipes]} onPress={() => router.push('/recipes' as any)}>
          <ThemedText style={styles.buttonText}>Recipes</ThemedText>
        </Pressable>
        <Pressable style={[styles.button, styles.shopping]} onPress={() => router.push('/shopping-list' as any)}>
          <ThemedText style={styles.buttonText}>Shopping List</ThemedText>
        </Pressable>
        <Pressable style={styles.button} onPress={() => signOut(auth)}>
          <ThemedText style={styles.buttonText}>Log out</ThemedText>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <ThemedText type="subtitle" style={styles.sectionTitle}>Use or Lose (≤ 1 day)</ThemedText>
        {useOrLose.length === 0 ? (
          <ThemedText style={styles.empty}>No items expiring within a day.</ThemedText>
        ) : (
          <View style={styles.cardGrid}>
            {useOrLose.map((it) => (
              <Pressable key={it.id} style={styles.card} onPress={() => router.push(`/item/${it.id}` as any)}>
                <View style={styles.cardHeader}>
                  <View style={[styles.statusDot, { backgroundColor: '#FF3B30' }]} />
                  <ThemedText style={styles.cardTitle}>{it.name}</ThemedText>
                </View>
                <ThemedText style={styles.cardMeta}>{it.location || 'Uncategorized'}</ThemedText>
                <ThemedText style={styles.cardMeta}>Expires: {it.expirationDate}</ThemedText>
              </Pressable>
            ))}
          </View>
        )}

        <ThemedText type="subtitle" style={styles.sectionTitle}>Expiring Soon (≤ 7 days)</ThemedText>
        {expiringSoon.length === 0 ? (
          <ThemedText style={styles.empty}>No items expiring soon.</ThemedText>
        ) : (
          <View style={styles.cardGrid}>
            {expiringSoon.map((it) => (
              <Pressable key={it.id} style={styles.card} onPress={() => router.push(`/item/${it.id}` as any)}>
                <View style={styles.cardHeader}>
                  <View style={[styles.statusDot, { backgroundColor: getExpiryStatusColor(it) }]} />
                  <ThemedText style={styles.cardTitle}>{it.name}</ThemedText>
                </View>
                <ThemedText style={styles.cardMeta}>{it.location || 'Uncategorized'}</ThemedText>
                <ThemedText style={styles.cardMeta}>Expires: {it.expirationDate}</ThemedText>
              </Pressable>
            ))}
          </View>
        )}

        {Object.entries(byLocation)
          .sort(([a], [b]) => {
            if (a === 'Past Items') return 1;
            if (b === 'Past Items') return -1;
            return a.localeCompare(b);
          })
          .map(([loc, arr]) => (
          <View key={loc} style={{ marginTop: 16 }}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>{loc}</ThemedText>
            {arr.length === 0 ? (
              <ThemedText style={styles.empty}>No items.</ThemedText>
            ) : (
              <View style={styles.cardGrid}>
                {arr.map((it) => (
                  <Pressable key={it.id} style={styles.card} onPress={() => router.push(`/item/${it.id}` as any)}>
                    <View style={styles.cardHeader}>
                      <View style={[styles.statusDot, { backgroundColor: getExpiryStatusColor(it) }]} />
                      <ThemedText style={styles.cardTitle}>{it.name}</ThemedText>
                    </View>
                    {it.expirationDate ? (
                      <ThemedText style={styles.cardMeta}>Expires: {it.expirationDate}</ThemedText>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
      <Pressable style={[styles.button, styles.analyticsButton]} onPress={() => router.push('/analytics' as any)}>
        <ThemedText style={styles.buttonText}>View Analytics</ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12 },
  actions: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  button: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', marginTop: 12 },
  primary: { backgroundColor: '#0A84FF' },
  secondary: { backgroundColor: '#34C759' },
  recipes: { backgroundColor: '#FF9500' },
  shopping: { backgroundColor: '#AF52DE' },
  buttonText: { color: 'white', fontWeight: '600' },
  scroll: { paddingBottom: 48, gap: 8 },
  sectionTitle: { marginTop: 8 },
  empty: { color: '#BFBFBF' },
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, width: '48%' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  cardTitle: { fontWeight: '600' },
  cardMeta: { color: '#BFBFBF' },
  analyticsButton: { backgroundColor: '#8E8E93' },
});
