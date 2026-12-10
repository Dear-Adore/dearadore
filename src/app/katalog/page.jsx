import { getActiveProducts, toProductSlug } from '../../lib/catalogStore';
import KatalogClient from './KatalogClient';

export const metadata = {
  title: 'Katalog Tema — Dear Adore',
  description:
    'Jelajahi koleksi tema undangan digital Dear Adore untuk pernikahan, ulang tahun, pawiwahan, mepandes, dan berbagai acara spesial.',
};

// Render on-demand on the Worker so build never requires FIREBASE_SERVICE_ACCOUNT;
// catalogStore's unstable_cache (300s + tag revalidation) still caches Firestore reads in R2.
export const dynamic = 'force-dynamic';

export default async function KatalogPage() {
  const active = await getActiveProducts();
  const mapped = active.map((p) => ({
    id: p.id,
    slug: p.slug || toProductSlug(p.name),
    title: p.name,
    category: p.category,
    tier: p.category || 'Basic',
    basePrice: p.basePrice || p.price || 89000,
    price: p.price,
    originalPrice: p.originalPrice || 0,
    hasDiscount: Boolean(p.hasDiscount),
    discountPercent: p.discountPercent || 0,
    date: p.createdAt,
    soldCount: 0,
    imageUrl: p.previewImage || 'https://via.placeholder.com/400x600',
    previewUrl: p.previewUrl || 'https://raden-amanda.dearadore.site',
    material: '',
    description: '',
    colors: p.colors || [],
    features: p.features || [],
    tags: p.tags || [],
  }));

  return <KatalogClient initialProducts={mapped} />;
}
