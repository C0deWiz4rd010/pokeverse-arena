import { describe, expect, it } from 'vitest';
import {
  NATIONAL_DEX_MAX,
  asGeneration,
  generationOfDexId,
  isNationalDexId,
  randomDexId,
  spriteUrl,
} from './dex';

describe('dex helpers', () => {
  it('knows the National Dex range', () => {
    expect(NATIONAL_DEX_MAX).toBe(1025);
    expect(isNationalDexId(1)).toBe(true);
    expect(isNationalDexId(1025)).toBe(true);
    expect(isNationalDexId(0)).toBe(false);
    expect(isNationalDexId(10034)).toBe(false);
    expect(isNationalDexId(2.5)).toBe(false);
  });

  it('draws random ids inside the range', () => {
    expect(randomDexId(() => 0)).toBe(1);
    expect(randomDexId(() => 0.999999)).toBe(NATIONAL_DEX_MAX);
    expect(randomDexId(() => 1)).toBe(NATIONAL_DEX_MAX);
  });

  it('derives the debut generation from the dex number', () => {
    expect(generationOfDexId(1)).toBe(1);
    expect(generationOfDexId(151)).toBe(1);
    expect(generationOfDexId(152)).toBe(2);
    expect(generationOfDexId(387)).toBe(4);
    expect(generationOfDexId(906)).toBe(9);
    expect(generationOfDexId(1025)).toBe(9);
    expect(generationOfDexId(10034)).toBe(0);
  });

  it('validates generations from user input', () => {
    expect(asGeneration('3')).toBe(3);
    expect(asGeneration(9)).toBe(9);
    expect(asGeneration('abc')).toBeNull();
    expect(asGeneration('0')).toBeNull();
    expect(asGeneration('10')).toBeNull();
    expect(asGeneration('1.5')).toBeNull();
  });

  it('builds small sprite urls', () => {
    expect(spriteUrl(25)).toMatch(/\/pokemon\/25\.png$/);
    expect(spriteUrl(25, true)).toMatch(/\/pokemon\/shiny\/25\.png$/);
  });
});
