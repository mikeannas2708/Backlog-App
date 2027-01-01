import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeCsv, gamesFromCsv } from '../client/src/csv.ts';

test('CSV: Nummern, Titel, Trennzeichen und Anführungszeichen', () => {
  const is = (text, ids, titles) => assert.deepEqual(gamesFromCsv(text), { ids, titles });
  is('game,id,hours\r\n"Warhammer 40,000: ""DoW""",4570,3\r\nPortal 2,620,9\r\n', ['4570', '620'], []);
  is('\uFEFFTitel;Stunden\nPortal 2;12,5\nHades;3\nportal 2;1\n', [], ['Portal 2', 'Hades']);
  is('App ID\tName\n620\tPortal 2\n\tHades\n', ['620'], ['Hades']);
  is('620\n1145360\n', ['620', '1145360'], []);
  is('Portal 2\nHades', [], ['Portal 2', 'Hades']);
  is('id,name\n1,Portal 2\n2,Hades\n', [], ['Portal 2', 'Hades']);
  is('Name,Link\nPortal 2,https://store.steampowered.com/app/620/Portal_2/\n', ['620'], []);
  is('Name,GameId,Source\nPortal 2,620,Steam\nAlan Wake 2,123456,Epic\n', ['620'], []);
  is('sep=;\nName;Notiz\n"Zeile\nzwei";x\n1942;y\n', [], ['Zeile\nzwei', '1942']);
  is('', [], []); is('a;b\n;\n', [], ['a']);
});

test('CSV aus Excel: Umlaute in Windows-Kodierung', () => {
  assert.equal(decodeCsv(Uint8Array.from([0x53, 0xfc, 0xdf, 0x99]).buffer), 'Süß™');
  assert.equal(decodeCsv(new TextEncoder().encode('Süß™').buffer), 'Süß™');
});
