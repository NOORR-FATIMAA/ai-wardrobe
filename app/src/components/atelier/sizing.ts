import type { WardrobeItem } from '@/lib/types';

// Proportions for the collection rail, so a jacket, a hoodie and a pair of trousers hang at believable
// sizes next to each other. All hanging pieces start at the hanger line; their height is a share of
// the space between the rail and the floor.

export type Group = 'all' | 'tops' | 'bottoms' | 'dresses' | 'outerwear' | 'shoes' | 'accessories';

export const GROUPS: { key: Group; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'tops', label: 'Tops' },
  { key: 'bottoms', label: 'Bottoms' },
  { key: 'dresses', label: 'Dresses' },
  { key: 'outerwear', label: 'Outerwear' },
  { key: 'shoes', label: 'Shoes' },
  { key: 'accessories', label: 'Accessories' },
];

const GROUP_OF: Record<string, Exclude<Group, 'all'>> = {
  top: 'tops', shirt: 'tops', tshirt: 'tops', knitwear: 'tops', activewear: 'tops', other: 'tops',
  trousers: 'bottoms', jeans: 'bottoms', shorts: 'bottoms', skirt: 'bottoms',
  dress: 'dresses', jumpsuit: 'dresses', traditional: 'dresses',
  outerwear: 'outerwear', suit: 'outerwear',
  shoes: 'shoes',
  bag: 'accessories', accessory: 'accessories',
};

export const groupOf = (item: WardrobeItem): Exclude<Group, 'all'> => GROUP_OF[item.category] ?? 'tops';

/** Shoes, bags and accessories stand on the floor; everything else hangs from the rail. */
export const standsOnFloor = (item: WardrobeItem) => ['shoes', 'bag', 'accessory'].includes(item.category);

/** Height as a share of the longest hanging piece (a coat or a long dress). */
const HEIGHT: Record<string, number> = {
  outerwear: 0.98, suit: 0.95, dress: 1, jumpsuit: 1, traditional: 1,
  trousers: 0.96, jeans: 0.94, skirt: 0.6, shorts: 0.5,
  knitwear: 0.74, top: 0.68, shirt: 0.74, tshirt: 0.64, activewear: 0.7, other: 0.7,
  shoes: 0.2, bag: 0.3, accessory: 0.16,
};

/** Width ÷ height before the picture has loaded (then its real proportions are used). */
const ASPECT: Record<string, number> = {
  outerwear: 0.82, suit: 0.78, dress: 0.56, jumpsuit: 0.5, traditional: 0.6,
  trousers: 0.45, jeans: 0.45, skirt: 0.85, shorts: 0.95,
  knitwear: 0.95, top: 0.92, shirt: 0.92, tshirt: 0.98, activewear: 0.8, other: 0.85,
  shoes: 1.8, bag: 1, accessory: 2.4,
};

export const heightShare = (item: WardrobeItem) => HEIGHT[item.category] ?? 0.72;
export const defaultAspect = (item: WardrobeItem) => ASPECT[item.category] ?? 0.85;

/** Size of a piece on the rail, in pixels, from the longest-piece height `unit`. */
export function garmentSize(item: WardrobeItem, unit: number, aspect = defaultAspect(item)) {
  const height = unit * heightShare(item);
  const width = Math.min(standsOnFloor(item) ? unit * 0.5 : unit * 0.95, height * aspect);
  // Very wide pictures are limited by width; keep their proportions.
  return { width, height: width < height * aspect ? width / aspect : height };
}
