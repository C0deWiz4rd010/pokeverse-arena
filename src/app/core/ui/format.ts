/** "bulbasaur" -> "Bulbasaur"; "mr-mime" -> "Mr Mime". */
export function titleCase(value: string): string {
  return value.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** 25 -> "#025". */
export function padId(id: number): string {
  return `#${String(id).padStart(3, '0')}`;
}

/** CSS variable for a type color, e.g. type 'fire' -> var(--type-fire). */
export function typeColorVar(type: string): string {
  return `var(--type-${type})`;
}

/**
 * 0.4 -> 1'04". Rounds to whole inches first, so the remainder can never reach 12
 * (0.6 m is 2'00", not 1'12").
 */
export function metersToFeet(m: number): string {
  const totalInches = Math.round(m * 39.3701);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${feet}'${String(inches).padStart(2, '0')}"`;
}

export function kgToLbs(kg: number): string {
  return `${(kg * 2.20462).toFixed(1)} lbs`;
}
