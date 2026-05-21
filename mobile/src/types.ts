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
  main_image_url: string | null;
  name: string;
  note: string | null;
  selling_price: number;
  shop_id: string;
};

export type ScanCandidate = {
  imageUrl: string | null;
  name: string;
  price: number;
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
  croppedImageUrl: string;
  originalImageUrl: string;
  results: ScanCandidate[];
  scanId: string;
};

export type NewProductFromScan = {
  brand?: string;
  category?: string;
  name: string;
  note?: string;
  sellingPrice: number;
};
