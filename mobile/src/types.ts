export type ShopRole = 'owner' | 'staff';

export type Shop = {
  id: string;
  name: string;
  role: ShopRole;
};

export type Product = {
  brand: string | null;
  category: string | null;
  id: string;
  is_active: boolean;
  main_image_url: string | null;
  name: string;
  note: string | null;
  priceVariants?: PriceVariant[];
  selling_price: number;
  shop_id: string;
};

export type ProductReference = {
  createdAt: string;
  id: string;
  imageUrl: string | null;
};

export type PriceVariant = {
  id?: string;
  label: string;
  sellingPrice: number;
};

export type ProductCategory = {
  id: string;
  name: string;
};

export type ScanCandidate = {
  imageUrl: string | null;
  name: string;
  price: number;
  priceVariants: PriceVariant[];
  productId: string;
  similarity: number;
};

export type ScanResponse = {
  analysis: {
    label: string;
    qualityScore: number;
    signature: string;
  };
  matchLevel: 'high' | 'medium' | 'low';
  results: ScanCandidate[];
  scanId: string;
};

export type NewProductFromScan = {
  category?: string;
  name: string;
  priceVariants?: PriceVariant[];
  referenceScanIds?: string[];
  sellingPrice: number;
};

export type ProductUpdate = NewProductFromScan & {
  scanId?: string;
};
