import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getProductBySlug } from '../../../lib/catalogStore';
import {
  DEFAULT_ESSENTIAL_FEATURES,
  DEFAULT_ADDITIONAL_FEATURES,
} from '../../../data/katalogData';
import ProductDetailClient from './ProductDetailClient';

export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  return [];
}

const getCachedProduct = cache((slug) => getProductBySlug(slug));

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const found = await getCachedProduct(slug);
  if (!found) {
    return {
      title: 'Tema Tidak Ditemukan — Dear Adore',
    };
  }

  return {
    title: `${found.name} — Dear Adore`,
    description: `Detail tema undangan digital ${found.name} (${found.category || 'Collection'}) dari Dear Adore.`,
    openGraph: found.previewImage
      ? {
          images: [found.previewImage],
        }
      : undefined,
  };
}

export default async function ProductDetailPage({ params }) {
  const { slug } = await params;
  const found = await getCachedProduct(slug);
  if (!found) {
    notFound();
  }

  const prodData = {
    id: found.id,
    title: found.name,
    name: found.name,
    category: found.category,
    price: found.price,
    originalPrice: found.originalPrice || 0,
    hasDiscount: Boolean(found.hasDiscount),
    discountPercent: found.discountPercent || 0,
    imageUrl: found.previewImage || 'https://via.placeholder.com/400x600',
    videoUrl: found.videoUrl || null,
    previewUrl: found.previewUrl || 'https://raden-amanda.dearadore.site',
    waktuPengerjaan: '1 - 3 Hari Kerja',
  };

  let eFeat = [...DEFAULT_ESSENTIAL_FEATURES];
  let aFeat = [...DEFAULT_ADDITIONAL_FEATURES];

  if (found.features && found.features.length > 0) {
    const dbEssential = found.features.filter(
      (f) => !DEFAULT_ADDITIONAL_FEATURES.includes(f) && f !== 'Amplop Digital'
    );
    eFeat = Array.from(new Set([...eFeat, ...dbEssential]));
    aFeat = found.features.filter(
      (f) => DEFAULT_ADDITIONAL_FEATURES.includes(f) || f === 'Amplop Digital'
    );
  }

  const featData = {
    essential: eFeat,
    additional: aFeat,
  };

  return <ProductDetailClient product={prodData} features={featData} slug={slug} />;
}
