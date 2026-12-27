/**
 * What you can set for Rift Hunter. It belongs to the device and not to a run: a run only remembers
 * the strongest help it was played with (`eased`), because the result has to say so.
 */
import { isRecord } from '../../../core/storage/guards';
import { NO_HELP, asHelp } from '../../../game/rift/help';
import { RISKS } from '../../../game/rift/risk';
import type { Assist, RiskLevel } from '../../../game/rift/types';

/** Null always means that nobody has chosen yet, so the default can still follow what it depends on. */
export interface RiftOptions extends Assist {
  /** Attack 1 fires by itself. Null: only while you play with your fingers. */
  readonly auto: boolean | null;
  /** Stick on the right, buttons on the left. */
  readonly swap: boolean;
  /** No shaking, flashing or particles. Null: as the device asks for it. */
  readonly calm: boolean | null;
  /** Everything dangerous can be told by its lines alone. */
  readonly outlines: boolean;
  /** The device vibrates when you are hurt. Null: as in the rest of the app. */
  readonly buzz: boolean | null;
  /** You have played the tutorial or did not want to, so it is not offered any more. */
  readonly taught: boolean;
  /** The level of risk you chose last. It may be one that is not open, for example in another save. */
  readonly risk: RiskLevel;
}

export const DEFAULT_OPTIONS: RiftOptions = {
  ...NO_HELP,
  auto: null,
  swap: false,
  calm: null,
  outlines: false,
  buzz: null,
  taught: false,
  risk: 0,
};

const orNull = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null);

/** From the storage, field by field: one that is damaged or missing gets its default. */
export function asRiftOptions(value: unknown): RiftOptions | undefined {
  if (!isRecord(value)) return undefined;
  return {
    ...asHelp(value),
    auto: orNull(value['auto']),
    swap: value['swap'] === true,
    calm: orNull(value['calm']),
    outlines: value['outlines'] === true,
    buzz: orNull(value['buzz']),
    taught: value['taught'] === true,
    risk: RISKS.find((one) => one === value['risk']) ?? 0,
  };
}
