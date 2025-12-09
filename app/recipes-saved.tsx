import { router } from 'expo-router';
import { collection, onSnapshot, query } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '../components/themed-text';
import { ThemedView } from '../components/themed-view';
import { auth, db } from '../firebase/client';

interface SavedRecipe { id: string; title: string; prepTime?: string | null; cookTime?: string | null; createdAt?: string; }

export default function SavedRecipesScreen() {
  const [recipes, setRecipes] = useState<SavedRecipe[]>([]);
  useEffect(() => {
    const user = auth.currentUser;
    if (!user || !db) return;
    const col = collection(db, 'users', user.uid, 'recipes');
    const unsub = onSnapshot(query(col), (snap) => {
      const rows = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as SavedRecipe[];
      // sort newest first by createdAt if present
      rows.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setRecipes(rows);
    });
    return () => unsub();
  }, []);

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Saved Recipes</ThemedText>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 12 }}>
        {recipes.length === 0 ? (
          <ThemedText style={styles.empty}>No saved recipes yet.</ThemedText>
        ) : (
          <View style={styles.list}>
            {recipes.map(r => (
              <Pressable key={r.id} style={styles.card} onPress={() => router.push(`/recipe/${r.id}` as any)}>
                <ThemedText style={styles.title}>{r.title}</ThemedText>
                {(r.prepTime || r.cookTime) ? (
                  <ThemedText style={styles.meta}>{[r.prepTime && `Prep: ${r.prepTime}`, r.cookTime && `Cook: ${r.cookTime}`].filter(Boolean).join(' | ')}</ThemedText>
                ) : null}
                {r.createdAt ? (
                  <ThemedText style={styles.meta}>Saved: {new Date(r.createdAt).toLocaleString()}</ThemedText>
                ) : null}
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  empty: { marginTop: 16, color: '#BFBFBF' },
  list: { gap: 12 },
  card: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12 },
  title: { fontWeight: '600' },
  meta: { color: '#BFBFBF' },
});
