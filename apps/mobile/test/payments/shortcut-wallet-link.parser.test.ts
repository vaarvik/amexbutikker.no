import { describe, expect, it } from 'vitest';
import { ShortcutWalletLinkParser } from '../../src/payments/shortcut-wallet-link.parser';

describe('ShortcutWalletLinkParser', () => {
  const parser = new ShortcutWalletLinkParser();

  it('reads the merchant and the amount', () => {
    expect(parser.parse({ merchant: ' Kaffebrenneriet ', amount: 'kr 49,00' })).toEqual({
      merchant: 'Kaffebrenneriet',
      amountNok: 49,
      card: 'amex',
    });
  });

  it('ignores a run by hand, where Shortcuts sends the variable names', () => {
    expect(parser.parse({ merchant: 'Merchant', amount: 'Amount' })).toBeNull();
    expect(parser.parse({ merchant: 'Forhandler', amount: 'Beløp' })).toBeNull();
  });

  it('reads the day it was paid, and ignores one that is not a date', () => {
    expect(parser.parse({ merchant: 'X', date: '2026-12-28' })?.date).toBe('2026-12-28');
    expect(parser.parse({ merchant: 'X', date: '28.12.2026' })).not.toHaveProperty('date');
  });

  it('reads where the phone paid, and ignores a position off the globe or half given', () => {
    expect(parser.parse({ merchant: 'X', lat: '59.9139', lng: '10.7522' })?.position).toEqual({
      lat: 59.9139,
      lng: 10.7522,
    });
    expect(parser.parse({ merchant: 'X', lat: '95', lng: '10' })).not.toHaveProperty('position');
    expect(parser.parse({ merchant: 'X', lat: '59.9' })).not.toHaveProperty('position');
    expect(parser.parse({ merchant: 'X', lat: 'nord', lng: '10' })).not.toHaveProperty('position');
  });

  it('reads card=other from "Registrer annen betaling"', () => {
    expect(parser.parse({ merchant: 'X', card: 'other' })?.card).toBe('other');
    expect(parser.parse({ merchant: 'X', card: 'visa' })?.card).toBe('amex');
  });

  it.each([
    ['249', 249],
    ['249,00 kr', 249],
    ['kr 1 299,50', 1300],
    ['1 299,49 kr', 1299],
    ['NOK 249.00', 249],
    ['1.299,50', 1300],
    ['1,299.50', 1300],
    ['1.299', 1299],
    ['12 500', 12500],
    ['249,-', 249],
  ])('reads %j as %d kroner', (amount, nok) => {
    expect(parser.parse({ merchant: 'X', amount })?.amountNok).toBe(nok);
  });

  it.each(['$12.00', '€5,00', '12,00 EUR', 'SEK 100', '', 'gratis', '0', '0,40', '-50', '1e9'])(
    'leaves out the amount %j',
    (amount) => {
      expect(parser.parse({ merchant: 'X', amount })).toEqual({
        merchant: 'X',
        amountNok: null,
        card: 'amex',
      });
    },
  );

  it('has no amount when the shortcut sent none', () => {
    expect(parser.parse({ merchant: 'X' })).toEqual({
      merchant: 'X',
      amountNok: null,
      card: 'amex',
    });
  });

  it('takes the first value of a repeated parameter and caps the merchant name', () => {
    expect(parser.parse({ merchant: ['A', 'B'], amount: ['10', '20'] })).toEqual({
      merchant: 'A',
      amountNok: 10,
      card: 'amex',
    });
    expect(parser.parse({ merchant: 'x'.repeat(300) })?.merchant).toHaveLength(200);
  });

  it.each([{}, { merchant: '  ' }, { merchant: [] }, { amount: '10' }])(
    'is null without a merchant name: %j',
    (params) => {
      expect(parser.parse(params)).toBeNull();
    },
  );
});
