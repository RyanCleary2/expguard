import { collection, onSnapshot, query } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '../components/themed-text';
import { ThemedView } from '../components/themed-view';
import { auth, db } from '../firebase/client';

export default function AnalyticsScreen() {
  const [items, setItems] = useState<any[]>([]);
  const ranges = useMemo(() => ['1M', '3M', '1Y', 'ALL'] as const, []);
  const [range, setRange] = useState<typeof ranges[number]>('ALL');

  useEffect(() => {
    const user = auth.currentUser;
    if (!user || !db) return;
    const col = collection(db, 'users', user.uid, 'items');
    const q = query(col);
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setItems(data);
    });
    return () => unsub();
  }, []);

  const totals = useMemo(() => {
    const now = new Date();
    const countsByCategory: Record<string, number> = {};
    let totalSpending = 0;
    let wastedCount = 0;
    const filtered = filterByRange(items, range);

    filtered.forEach((it) => {
      const cats: string[] = (it.foodCategories || []);
      cats.forEach((c) => {
        countsByCategory[c] = (countsByCategory[c] || 0) + 1;
      });
      if (typeof it.price === 'number') totalSpending += it.price;

      // Wasted heuristic: expired and not fully consumed
      const expStr: string | null = it.expirationDate || null;
      const usedAmount: number = Number(it.usedAmount || 0);
      const totalAmount: number = Number(it.totalAmount || 1); // default 1 item
      const consumed = usedAmount >= totalAmount;
      if (expStr && !consumed) {
        const exp = new Date(expStr);
        if (!isNaN(exp.getTime()) && exp < now) wastedCount += 1;
      }
    });

    return { countsByCategory, totalSpending, wastedCount };
  }, [items]);

  // Items that will expire (now or in the future) — list with cost and total
  const expiringItemsData = useMemo(() => {
    const now = new Date();
    const filtered = filterByRange(items, range);
    const expiring = filtered.filter((it) => {
      const s = it.expirationDate as string | null;
      if (!s) return false;
      const d = new Date(s);
      return !isNaN(d.getTime()) && d >= now; // not yet expired
    }).sort((a, b) => new Date(a.expirationDate).getTime() - new Date(b.expirationDate).getTime());
    const totalExpiringCost = expiring.reduce((sum, it) => sum + (typeof it.price === 'number' ? it.price : 0), 0);
    return { expiring, totalExpiringCost };
  }, [items, range]);

  // Items wasted (expired and not fully consumed) — list with cost and total
  const wastedItemsData = useMemo(() => {
    const now = new Date();
    const filtered = filterByRange(items, range);
    const wasted = filtered.filter((it) => {
      const s = it.expirationDate as string | null;
      if (!s) return false;
      const d = new Date(s);
      if (isNaN(d.getTime()) || d >= now) return false; // expired only
      const usedAmount: number = Number(it.usedAmount || 0);
      const totalAmount: number = Number(it.totalAmount || 1);
      const consumed = usedAmount >= totalAmount;
      return !consumed;
    }).sort((a, b) => new Date(b.expirationDate).getTime() - new Date(a.expirationDate).getTime());
    const totalWastedCost = wasted.reduce((sum, it) => sum + (typeof it.price === 'number' ? it.price : 0), 0);
    return { wasted, totalWastedCost };
  }, [items, range]);

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Analytics</ThemedText>
      <View style={styles.rangeRow}>
        {ranges.map(r => {
          const selected = range === r;
          return (
            <Pressable key={r} style={[styles.rangeChip, selected && styles.rangeChipSelected]} onPress={() => setRange(r)}>
              <ThemedText style={selected ? styles.rangeChipTextSelected : undefined}>{labelFor(r)}</ThemedText>
            </Pressable>
          );
        })}
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <ThemedText style={styles.cardTitle}>Total Spending</ThemedText>
          <ThemedText>${totals.totalSpending.toFixed(2)}</ThemedText>
        </View>
        <View style={styles.card}>
          <ThemedText style={styles.cardTitle}>Total Cost of Expiring Items</ThemedText>
          <ThemedText>${expiringItemsData.totalExpiringCost.toFixed(2)}</ThemedText>
        </View>
        <View style={styles.card}>
          <ThemedText style={styles.cardTitle}>Expiring Items (cost)</ThemedText>
          {expiringItemsData.expiring.length === 0 ? (
            <ThemedText style={styles.empty}>No items with upcoming expiration.</ThemedText>
          ) : (
            expiringItemsData.expiring.map((it) => (
              <View key={it.id} style={styles.row}>
                <ThemedText>{it.name}</ThemedText>
                <ThemedText>
                  {typeof it.price === 'number' ? `$${it.price.toFixed(2)}` : '$0.00'}
                </ThemedText>
              </View>
            ))
          )}
        </View>
        <View style={styles.card}>
          <ThemedText style={styles.cardTitle}>Total Cost of Wasted Items</ThemedText>
          <ThemedText>${wastedItemsData.totalWastedCost.toFixed(2)}</ThemedText>
        </View>
        <View style={styles.card}>
          <ThemedText style={styles.cardTitle}>Wasted Items (expired, cost)</ThemedText>
          {wastedItemsData.wasted.length === 0 ? (
            <ThemedText style={styles.empty}>No wasted items.</ThemedText>
          ) : (
            wastedItemsData.wasted.map((it) => (
              <View key={it.id} style={styles.row}>
                <ThemedText>{it.name}</ThemedText>
                <ThemedText>
                  {typeof it.price === 'number' ? `$${it.price.toFixed(2)}` : '$0.00'}
                </ThemedText>
              </View>
            ))
          )}
        </View>
        <View style={styles.card}>
          <ThemedText style={styles.cardTitle}>Food Wasted</ThemedText>
          <ThemedText>{totals.wastedCount} items</ThemedText>
        </View>
        <View style={styles.card}>
          <ThemedText style={styles.cardTitle}>Counts by Food Category</ThemedText>
          {Object.keys(totals.countsByCategory).length === 0 ? (
            <ThemedText style={styles.empty}>No data yet.</ThemedText>
          ) : (
            Object.entries(totals.countsByCategory).map(([cat, count]) => (
              <View key={cat} style={styles.row}>
                <ThemedText>{cat}</ThemedText>
                <ThemedText>{count}</ThemedText>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </ThemedView>
  );
}

function labelFor(r: '1M' | '3M' | '1Y' | 'ALL') {
  switch (r) {
    case '1M': return '1 Month';
    case '3M': return 'Past 3 Months';
    case '1Y': return '1 Year';
    case 'ALL': return 'All Time';
  }
}

function filterByRange(items: any[], range: '1M' | '3M' | '1Y' | 'ALL') {
  if (range === 'ALL') return items;
  const now = new Date();
  let start = new Date(now);
  if (range === '1M') {
    start.setMonth(start.getMonth() - 1);
  } else if (range === '3M') {
    start.setMonth(start.getMonth() - 3);
  } else if (range === '1Y') {
    start.setFullYear(start.getFullYear() - 1);
  }
  // Use createdAt if present; fallback to expirationDate
  return items.filter((it) => {
    const createdAt = it.createdAt;
    let date: Date | null = null;
    if (createdAt && createdAt.toDate) {
      // Firestore Timestamp
      try { date = createdAt.toDate(); } catch { date = null; }
    } else if (typeof createdAt === 'string') {
      const d = new Date(createdAt);
      date = isNaN(d.getTime()) ? null : d;
    }
    if (!date) {
      const expStr = it.expirationDate as string | null;
      if (expStr) {
        const d = new Date(expStr);
        date = isNaN(d.getTime()) ? null : d;
      }
    }
    if (!date) return true; // include if no date info
    return date >= start && date <= now;
  });
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12 },
  scroll: { gap: 12, paddingBottom: 48 },
  rangeRow: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  rangeChip: { borderWidth: 1, borderColor: '#ccc', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  rangeChipSelected: { backgroundColor: '#0A84FF', borderColor: '#0A84FF' },
  rangeChipTextSelected: { color: '#fff', fontWeight: '600' },
  card: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12 },
  cardTitle: { fontWeight: '600', marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  empty: { color: '#BFBFBF' },
});
