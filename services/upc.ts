export type ProductDetails = {
  name: string;
  brand?: string;
  image?: string;
};

// Reads base URL and key from Expo public envs
const BASE = process.env.EXPO_PUBLIC_UPC_API_BASE || 'https://api.upcitemdb.com';
const KEY = process.env.EXPO_PUBLIC_UPC_API_KEY;

// Example UPCItemDB v1 style (adjust if your service differs)
// Some UPC APIs require POST with key in headers; adapt as needed.
export async function fetchProductDetails(barcode: string): Promise<ProductDetails | null> {
  if (!KEY) {
    console.warn('UPC API key not set. Falling back will occur.');
    return null;
  }
  try {
    const res = await fetch(`${BASE}/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`, {
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': KEY,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const item = (data.items && data.items[0]) || null;
    if (!item) return null;
    return {
      name: item.title || item.brand || 'Unknown',
      brand: item.brand || undefined,
      image: item.images && item.images[0] ? item.images[0] : undefined,
    };
  } catch (e) {
    return null;
  }
}
