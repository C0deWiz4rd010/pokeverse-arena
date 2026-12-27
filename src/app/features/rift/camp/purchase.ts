import { buyItem, type CampItem, type Refusal } from '../../../game/rift/camp';
import type { RiftService } from '../rift.service';

/** What came of a purchase. With anything but `done` no shard was spent. */
export type Purchase = 'done' | 'unsaved' | Refusal;

/** Buys something in the camp; it counts from the next run on. */
export const purchase = (rift: RiftService, item: CampItem): Promise<Purchase> =>
  rift.spend((meta) => buyItem(meta, item));
