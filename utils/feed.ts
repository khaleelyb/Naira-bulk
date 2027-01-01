interface FeedListing {
  sellerId: string;
}

/**
 * Mixes listings from different sellers so one seller uploading many items
 * cannot take over a feed. Each round takes one listing from every seller
 * before moving on to the next round, keeping the incoming order (newest
 * first) inside each seller. Boosted sellers go first in every round without
 * crowding everyone else out.
 */
export function interleaveBySeller<T extends FeedListing>(
  products: T[],
  boostedSellerIds: Set<string> = new Set(),
): T[] {
  const groups = new Map<string, T[]>();
  for (const product of products) {
    const group = groups.get(product.sellerId);
    if (group) group.push(product);
    else groups.set(product.sellerId, [product]);
  }
  if (groups.size <= 1) return products;

  const sellers = [...groups.keys()]
    .map((sellerId, index) => ({
      sellerId,
      index,
      weight: boostedSellerIds.has(sellerId) ? 0 : 1,
    }))
    .sort((a, b) => a.weight - b.weight || a.index - b.index)
    .map(entry => entry.sellerId);

  const result: T[] = [];
  let round = 0;
  let added = true;
  while (added) {
    added = false;
    for (const sellerId of sellers) {
      const group = groups.get(sellerId)!;
      if (round < group.length) {
        result.push(group[round]);
        added = true;
      }
    }
    round += 1;
  }
  return result;
}
