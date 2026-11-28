import { describe, it, expect } from 'vitest';
import { parseItalianAddress as p, sameTown } from '../../supabase/functions/_shared/italianAddress';

describe('parseItalianAddress', () => {
  it('via + civico + comune', () => {
    expect(p('Via Roma 1, Pontedera')).toEqual({ street: 'Via Roma', houseNumber: '1', postcode: null, town: 'Pontedera', province: null });
  });
  it('CAP e provincia tra parentesi', () => {
    expect(p('Via Roma, 1 - 56025 Pontedera (PI)')).toEqual({ street: 'Via Roma', houseNumber: '1', postcode: '56025', town: 'Pontedera', province: 'PI' });
  });
  it('civico con lettera e provincia senza parentesi', () => {
    const r = p('Piazza Garibaldi 3/A, Ponsacco PI');
    expect(r.houseNumber).toBe('3/A'); expect(r.town).toBe('Ponsacco'); expect(r.province).toBe('PI'); expect(r.street).toBe('Piazza Garibaldi');
  });
  it('comune passato a parte', () => {
    expect(p('Via Francesco de Sanctis, 8', 'Pistoia')).toEqual({ street: 'Via Francesco de Sanctis', houseNumber: '8', postcode: null, town: 'Pistoia', province: null });
  });
  it('comune ripetuto nell’indirizzo', () => {
    const r = p('Via Milano 1, Torino', 'Torino');
    expect(r.street).toBe('Via Milano'); expect(r.town).toBe('Torino');
  });
  it('bis', () => { expect(p('Via Roma 12 bis, Pisa').houseNumber).toBe('12 bis'); });
  it('senza civico', () => {
    const r = p('Località Le Melorie, Ponsacco');
    expect(r.street).toBe('Località Le Melorie'); expect(r.houseNumber).toBeNull(); expect(r.town).toBe('Ponsacco');
  });
  it('solo comune', () => { expect(p('', 'Lari').town).toBe('Lari'); });
  it('sameTown tollera accenti e frazioni', () => {
    expect(sameTown('Casciana Terme Lari', 'casciana terme')).toBe(true);
    expect(sameTown("Sant'Angelo", 'Santangelo')).toBe(true);
    expect(sameTown('Vicenza', 'Pontedera')).toBe(false);
  });
});
