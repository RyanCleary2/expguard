import { collection, deleteDoc, doc, onSnapshot, query, updateDoc } from 'firebase/firestore';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ThemedText } from '../components/themed-text';
import { ThemedView } from '../components/themed-view';
import { auth, db } from '../firebase/client';

interface ItemDoc { id: string; name: string; price?: number; percentUsed?: number; consumed?: boolean; location?: string; }
interface ShoppingDoc { id: string; name: string; amount?: string; price?: number | null; recipeTitle?: string; status?: string; }

export default function ShoppingListScreen() {
  const [items, setItems] = useState<ItemDoc[]>([]);
  const [planned, setPlanned] = useState<ShoppingDoc[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');

  useEffect(() => {
    const user = auth.currentUser;
    if (!user || !db) return;
    const col = collection(db, 'users', user.uid, 'items');
    const q = query(col);
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as ItemDoc[];
      setItems(data);
    });
    const shopCol = collection(db, 'users', user.uid, 'shopping');
    const unsub2 = onSnapshot(query(shopCol), (snap) => {
      const rows = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as ShoppingDoc[];
      setPlanned(rows);
    });
    return () => { unsub(); unsub2(); };
  }, []);

  // Heuristic: Items consumed OR percentUsed >= 90 need replenishment.
  const replenish = useMemo(() => items.filter(i => i.consumed || (typeof i.percentUsed === 'number' && i.percentUsed >= 90)), [items]);
  const totalCost = useMemo(() => replenish.reduce((sum, it) => sum + (typeof it.price === 'number' ? it.price : 0), 0), [replenish]);
  const plannedTotal = useMemo(() => planned.reduce((sum, it) => sum + (typeof it.price === 'number' ? it.price : 0), 0), [planned]);

  const handleUpdatePrice = async (itemId: string) => {
    if (!db || !auth.currentUser) return;
    const price = parseFloat(editPrice);
    if (isNaN(price) || price < 0) {
      Alert.alert('Invalid price');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid, 'shopping', itemId), { price });
      setEditingId(null);
      setEditPrice('');
    } catch (err) {
      console.error(err);
      Alert.alert('Failed to update price');
    }
  };

  const handleRemovePlanned = async (itemId: string) => {
    if (!db || !auth.currentUser) return;
    Alert.alert('Remove Item', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        try {
          const user = auth.currentUser;
          if (user && db) {
            await deleteDoc(doc(db, 'users', user.uid, 'shopping', itemId));
          }
        } catch (err) {
          console.error(err);
          Alert.alert('Failed to remove item');
        }
      }},
    ]);
  };

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Shopping List</ThemedText>
      <ThemedText style={styles.total}>Estimated Cost: ${(totalCost + plannedTotal).toFixed(2)}</ThemedText>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 12 }}>
        <ThemedText style={styles.section}>Planned Purchases</ThemedText>
        {planned.length === 0 ? (
          <ThemedText style={styles.empty}>No planned purchases.</ThemedText>
        ) : (
          <View style={styles.list}>
            {planned.map(it => (
              <View key={it.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <ThemedText style={styles.name}>{it.name}</ThemedText>
                  {it.amount ? <ThemedText style={styles.meta}>{it.amount}</ThemedText> : null}
                  {it.recipeTitle ? <ThemedText style={styles.meta}>From: {it.recipeTitle}</ThemedText> : null}
                </View>
                {editingId === it.id ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TextInput
                      style={styles.input}
                      value={editPrice}
                      onChangeText={setEditPrice}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor="#BFBFBF"
                      autoFocus
                    />
                    <Pressable onPress={() => handleUpdatePrice(it.id)} style={styles.btn}>
                      <ThemedText style={styles.btnText}>Save</ThemedText>
                    </Pressable>
                    <Pressable onPress={() => { setEditingId(null); setEditPrice(''); }} style={styles.btn}>
                      <ThemedText style={styles.btnText}>Cancel</ThemedText>
                    </Pressable>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Pressable onPress={() => { setEditingId(it.id); setEditPrice(String(typeof it.price === 'number' ? it.price : 0)); }}>
                      <ThemedText style={styles.price}>${(typeof it.price === 'number' ? it.price : 0).toFixed(2)}</ThemedText>
                    </Pressable>
                    <Pressable onPress={() => handleRemovePlanned(it.id)} style={styles.removeBtn}>
                      <ThemedText style={styles.removeBtnText}>×</ThemedText>
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>
        )}
        <ThemedText style={styles.section}>Replenish Soon</ThemedText>
        {replenish.length === 0 ? (
          <ThemedText style={styles.empty}>No items need replenishment yet.</ThemedText>
        ) : (
          <View style={styles.list}> 
            {replenish.map(it => (
              <View key={it.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <ThemedText style={styles.name}>{it.name}</ThemedText>
                  {typeof it.percentUsed === 'number' && (
                    <ThemedText style={styles.meta}>Used: {Math.round(it.percentUsed)}%</ThemedText>
                  )}
                  {it.location && <ThemedText style={styles.meta}>{it.location}</ThemedText>}
                </View>
                <ThemedText style={styles.price}>${(typeof it.price === 'number' ? it.price : 0).toFixed(2)}</ThemedText>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      <ThemedText style={styles.hint}>List is based on consumed or ≥90% used items.</ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  total: { marginTop: 8, fontWeight: '600' },
  section: { marginTop: 12, fontWeight: '600' },
  empty: { marginTop: 16, color: '#BFBFBF' },
  list: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12 },
  name: { fontWeight: '600' },
  meta: { color: '#BFBFBF', fontSize: 12 },
  price: { fontWeight: '600', marginLeft: 8 },
  hint: { marginTop: 8, color: '#BFBFBF', fontSize: 12, textAlign: 'center' },
  input: { 
    borderWidth: 1, 
    borderColor: '#ddd', 
    borderRadius: 6, 
    padding: 6, 
    width: 80, 
    color: '#fff',
    backgroundColor: '#1a1a1a'
  },
  btn: { 
    backgroundColor: '#007AFF', 
    paddingHorizontal: 12, 
    paddingVertical: 6, 
    borderRadius: 6 
  },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 12 },
  removeBtn: { 
    backgroundColor: '#FF3B30', 
    width: 28, 
    height: 28, 
    borderRadius: 14, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  removeBtnText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
});
