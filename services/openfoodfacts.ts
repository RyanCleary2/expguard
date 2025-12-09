export type ProductDetails = {
  name: string;
  brand?: string;
  image?: string;
};

export async function fetchProductDetails(barcode: string): Promise<ProductDetails | null> {
  const url = `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  return {
    name: p.product_name || p.generic_name || 'Unknown',
    brand: p.brands || undefined,
    image: p.image_front_url || p.image_url || undefined,
  };
}
