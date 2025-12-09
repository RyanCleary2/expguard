import { router, useLocalSearchParams } from 'expo-router';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ThemedText } from '../../components/themed-text';
import { ThemedView } from '../../components/themed-view';
import { auth, db } from '../../firebase/client';

export default function ItemDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [percentUsed, setPercentUsed] = useState('');

  useEffect(() => {
    const user = auth.currentUser;
    if (!user || !db || !id) return;
    const ref = doc(db, 'users', user.uid, 'items', id);
    getDoc(ref)
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setItem({ id: snap.id, ...data });
          if (typeof data.percentUsed === 'number') {
            setPercentUsed(String(Math.min(100, Math.max(0, Math.round(data.percentUsed)))));
          } else if (typeof data.totalAmount === 'number' && typeof data.usedAmount === 'number' && data.totalAmount > 0) {
            const pct = Math.min(100, Math.max(0, Math.round((data.usedAmount / data.totalAmount) * 100)));
            setPercentUsed(String(pct));
          }
        }
      })
      .catch((e) => Alert.alert('Error', e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const onUpdateUsage = async () => {
    if (!item) return;
    const user = auth.currentUser;
    if (!user || !db) return;
    const ref = doc(db, 'users', user.uid, 'items', item.id);
    const pct = Number(percentUsed);
    if (isNaN(pct) || pct < 0 || pct > 100) {
      Alert.alert('Invalid percentage', 'Enter a value between 0 and 100');
      return;
    }
    const consumed = pct >= 100;
    const update: any = { percentUsed: pct, consumed };
    // If we have a totalAmount stored, also update usedAmount for analytics consistency
    const ta = typeof item.totalAmount === 'number' ? item.totalAmount : undefined;
    if (ta && ta > 0) {
      const ua = Math.round((pct / 100) * ta * 100) / 100;
      update.usedAmount = ua;
      update.totalAmount = ta;
    }
    await updateDoc(ref, update);
    Alert.alert('Saved', 'Usage updated');
  };

  const onMarkConsumed = async () => {
    if (!item) return;
    const user = auth.currentUser;
    if (!user || !db) return;
    const ref = doc(db, 'users', user.uid, 'items', item.id);
    const ta = typeof item.totalAmount === 'number' ? item.totalAmount : 1;
    await updateDoc(ref, { percentUsed: 100, usedAmount: ta, totalAmount: ta, consumed: true, location: 'Past Items' });
    Alert.alert('Saved', 'Marked as consumed');
  };

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <ThemedText>Loading…</ThemedText>
      </ThemedView>
    );
  }

  if (!item) {
    return (
      <ThemedView style={styles.container}>
        <ThemedText>Item not found</ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">{item.name}</ThemedText>
      <View style={styles.info}>
        <ThemedText>Location: {item.location || 'Uncategorized'}</ThemedText>
        {item.expirationDate ? <ThemedText>Expires: {item.expirationDate}</ThemedText> : null}
        {Array.isArray(item.usageTypes) && item.usageTypes.length > 0 && (
          <ThemedText>Usage: {item.usageTypes.join(', ')}</ThemedText>
        )}
        {Array.isArray(item.foodCategories) && item.foodCategories.length > 0 && (
          <ThemedText>Categories: {item.foodCategories.join(', ')}</ThemedText>
        )}
        {Array.isArray(item.mealOccasions) && item.mealOccasions.length > 0 && (
          <ThemedText>Occasions: {item.mealOccasions.join(', ')}</ThemedText>
        )}
        {Array.isArray(item.dietaryAttributes) && item.dietaryAttributes.length > 0 && (
          <ThemedText>Attributes: {item.dietaryAttributes.join(', ')}</ThemedText>
        )}
        {typeof item.price === 'number' ? <ThemedText>Price: ${item.price.toFixed(2)}</ThemedText> : null}
      </View>

      <View style={styles.usage}>
        <ThemedText style={styles.label}>Usage Tracking</ThemedText>
        <TextInput style={styles.input} value={percentUsed} onChangeText={setPercentUsed} placeholder="Percent used (0-100)" keyboardType="number-pad" />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable style={[styles.button, styles.primary]} onPress={onUpdateUsage}>
            <ThemedText style={styles.buttonText}>Save Usage</ThemedText>
          </Pressable>
          <Pressable style={[styles.button, styles.secondary]} onPress={onMarkConsumed}>
            <ThemedText style={styles.buttonText}>Mark Consumed</ThemedText>
          </Pressable>
        </View>
      </View>

      <Pressable style={styles.button} onPress={() => router.back()}>
        <ThemedText style={styles.buttonText}>Back</ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12 },
  info: { gap: 6 },
  usage: { marginTop: 12, gap: 8 },
  label: { fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#fff' },
  button: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', marginTop: 12 },
  primary: { backgroundColor: '#0A84FF' },
  secondary: { backgroundColor: '#34C759' },
  buttonText: { color: 'white', fontWeight: '600' },
});
