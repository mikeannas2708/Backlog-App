/**
 * Zuordnung von Steam-Achievements zu DLCs. Steam liefert sie seit Herbst 2026 selbst mit, aber nur, wenn das Studio sie eingetragen hat.
 * Für einige bekannte Spiele ohne diese Angabe steht sie hier, erkannt an der Kennung des Achievements. Eine Angabe von Steam hat immer Vorrang.
 */
const number = (id) => Number(id.match(/^(?:NEW_ACHIEVEMENT|Achievement)_(\d+)/)?.[1] ?? 0);
const from = (a, b) => (id) => number(id) >= a && number(id) <= b;
const oneOf = (...ids) => (id) => ids.includes(id);
const like = (pattern) => (id) => pattern.test(id);
const skyrim = (dawnguard, hearthfire, dragonborn) => [[dawnguard, 'Dawnguard', from(51, 60)], [hearthfire, 'Hearthfire', from(61, 65)], [dragonborn, 'Dragonborn', from(66, 75)]];

const KNOWN = {
  292030: [['378649', 'Hearts of Stone', (id) => id.startsWith('EP1_')], ['378648', 'Blood and Wine', (id) => id.startsWith('EP2_')]],
  377160: [['435870', 'Automatron', from(51, 55)], ['435880', 'Wasteland Workshop', from(56, 58)], ['435881', 'Far Harbor', from(59, 68)], ['480630', 'Contraptions Workshop', from(69, 71)], ['480631', 'Vault-Tec Workshop', from(72, 74)], ['490650', 'Nuka-World', from(75, 84)]],
  72850: skyrim('211720', '220760', '226880'),
  // In der Special Edition sind die Erweiterungen enthalten, es gibt sie dort nicht einzeln.
  489830: skyrim(null, null, null),
  1091500: [['2138330', 'Phantom Liberty', oneOf('KingOfTheCups', 'KingOfThePentacles', 'KingOfTheWands', 'KingOfTheSwords', 'TheTower', 'Kingmaker', 'AllThePresidentsMen', 'DirtyWork', 'HydraIsDead', 'EasyComeEasyGo', 'IHateSpider', 'RelicMaster', 'DogtownLaw')]],
  588650: [
    ['1046440', 'Rise of the Giant', like(/^BIOME_REACHED_(CAVERN|GIANT|ASTROLAB|OBSERVATORY)$|^FIGHT_BEAT_(GIANT|COLLECTOR)/)],
    ['1204130', 'The Bad Seed', like(/^BIOME_REACHED_(GREENHOUSE|SWAMP|SWAMPHEART)$|^FIGHT_BEAT_MAMATICK|MUSHROOM_BOI$/)],
    ['1451460', 'Fatal Falls', like(/^BIOME_REACHED_(GARDENER|CLIFF|TUMULUS)$|^FIGHT_BEAT_GARDENER|^FEAT_(NECROMANT_REVIVE|FLYINGSWORD|LIGHTNING_WATER|COMBO_SICKLES|PENDULO|COSTUME_REQUIRED)/)],
    ['1580050', 'The Queen and the Sea', like(/^BIOME_REACHED_(SHIPWRECK|LIGHTHOUSE|QUEENARENA)$|^FIGHT_BEAT_(QUEEN|AMAZONS)|^FEAT_(STAPHY|KILL_PIRATE|WRECKINGBALL|HANDHOOK|SHARK|SERVANT|TWO_PETS)/)],
    ['2101430', 'Return to Castlevania', like(/^BIOME_REACHED_(PGARDEN|PCASTLE|DEATH|DOOKU)$|^FIGHT_BEAT_(DEATH|DOOKU)|^FEAT_(CAT_KILL|AXE_KILL|VKILLER|BIBLE)/)],
  ],
  268910: [['1117850', 'The Delicious Last Course', oneOf('CompleteWorldDLC', 'ARankWorldDLC', 'DefeatBossAsChalice', 'DefeatXBossesAsChalice', 'ChaliceSuperWin', 'DefeatBossDLCWeapon', 'DefeatAllKOG', 'DefeatKOGGauntlet', 'DefeatSaltbaker', 'SRankAnyDLC', 'DefeatBossNoMinions', 'HP9', 'DefeatDevilPhase2', 'Paladin')]],
  49520: [[null, 'Captain Scarlett and her Pirate’s Booty', from(51, 53)], [null, 'Mr. Torgue’s Campaign of Carnage', from(54, 56)], [null, 'Sir Hammerlock’s Big Game Hunt', from(57, 59)], [null, 'Tiny Tina’s Assault on Dragon Keep', from(60, 69)], ['872280', 'Commander Lilith & the Fight for Sanctuary', from(70, 75)]],
};

export const knownDlcs = (appid) => (KNOWN[appid] ?? []).flatMap(([dlc]) => (dlc ? [dlc] : []));

/** Ergänzt je Achievement set: null für das Hauptspiel, sonst DLC-Nummer und Name. official sagt, ob die Angabe von Steam stammt. */
export function withSets(appid, items, official) {
  if (official) return items.map((a) => ({ ...a, set: official.get(a.id) ?? null }));
  return items.map((a) => { const hit = KNOWN[appid]?.find(([, , is]) => is(a.id)); return { ...a, set: hit ? { dlc: hit[0], name: hit[1] } : null }; });
}
