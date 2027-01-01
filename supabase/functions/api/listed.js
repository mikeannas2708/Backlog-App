/**
 * Verpassbare Achievements bekannter Steam-Spiele, nachgeschlagen in den genannten Guides. Erkannt werden sie an der Kennung bei Steam.
 * Für diese Spiele fragt die App die Steam-Community nicht.
 */
const LISTED = {
  292030: [
    ['Gaming Guide: The Witcher 3', 'https://allthings.how/the-witcher-3-trophy-guide-all-achievements-and-missables/', 'FRIENDS_WITH_BENEFITS FULL_CREW ASSASSIN MAKER CARD_COLLECTOR GWENT_MASTER EVEN_ODDS THE_PROFESSIONAL THE_DOPPLER_EFFECT WOODLAND_SPIRIT FEARLESS_VAMPIRE_SLAYER FAST_AND_FURIOUS BRAWL_MASTER FIST_OF_THE_SOUTH_STAR EP2_2 EP2_3'],
    ['ConsolePulse: Hearts of Stone', 'https://consolepulse.com/multiplatform/the-witcher/guides/the-witcher-3-hearts-of-stone-achievements-missables-guide', 'EP1_2 EP1_3 EP1_4 EP1_6'],
    ['ConsolePulse: Blood and Wine', 'https://consolepulse.com/multiplatform/the-witcher/guides/the-witcher-3-blood-and-wine-achievements-missables-guide', 'EP2_13 EP2_4 EP2_9'],
  ],
  2358720: [
    ['PowerPyx: Black Myth Wukong', 'https://www.powerpyx.com/black-myth-wukong-trophy-guide-roadmap/', '81051 81049 81063 81067 81079 81078 81073'],
  ],
  374320: [
    ['PowerPyx: Dark Souls 3', 'https://powerpyx.com/guides/dark-souls-3-trophy-guide.html', 'ACH22 ACH23 ACH03'],
  ],
  1245620: [
    ['WIN.gg: Elden Ring', 'https://win.gg/news/every-elden-ring-trophy-and-achievement-which-are-missable/', 'ACH14'],
  ],
  1030300: [
    ['Gaming How-To: Silksong', 'https://allthings.how/silksong-achievements-and-trophies-what-they-are-whats-missable-and-how-to-plan-your-runs/', 'DEFEATED_LACE_1 ENDING_D'],
  ],
  377160: [
    ['Nerdburglars: Fallout 4', 'https://nerdburglars.net/trophy-guides/fallout-4/', 'NEW_ACHIEVEMENT_8_0 NEW_ACHIEVEMENT_10_0 NEW_ACHIEVEMENT_11_0 NEW_ACHIEVEMENT_12_0 NEW_ACHIEVEMENT_17_0 NEW_ACHIEVEMENT_18_0 NEW_ACHIEVEMENT_20_0 NEW_ACHIEVEMENT_21_0 NEW_ACHIEVEMENT_62_0 NEW_ACHIEVEMENT_75_0 NEW_ACHIEVEMENT_78_0 NEW_ACHIEVEMENT_79_0 NEW_ACHIEVEMENT_83_0 NEW_ACHIEVEMENT_84_0'],
  ],
  1174180: [
    ['PowerPyx: Red Dead Redemption 2', 'https://www.powerpyx.com/red-dead-redemption-2-trophy-guide/', 'Achievement11 Achievement14 Achievement19 Achievement26'],
  ],
  1091500: [
    ['PowerPyx: Cyberpunk 2077', 'https://www.powerpyx.com/cyberpunk-2077-trophy-guide-roadmap/', 'TheDevil TheSun TheStar Temperance NeverFadeAway BushidoAndChill QueenOfTheHighway UnderPressure FollowingTheRiver BornToBeWild Roleplayer HandyMan Specialist VForVendetta'],
  ],
  814380: [
    ['PowerPyx: Sekiro', 'https://www.powerpyx.com/sekiro-shadows-die-twice-trophy-guide-roadmap/', 'ACH01 ACH02 ACH07 ACH09 ACH10 ACH11 ACH12 ACH13 ACH26 ACH27 ACH28 ACH29 ACH30 ACH31 ACH33'],
  ],
  1086940: [
    ['Nerdburglars: Baldur’s Gate 3', 'https://nerdburglars.net/trophy-guides/baldurs-gate-3/', 'BG3_Quest14 BG3_Quest19 BG3_Quest20 BG3_Quest21 BG3_Quest22 BG3_Quest23 BG3_Quest24 BG3_Quest25 BG3_Quest26 BG3_Quest27 BG3_Quest31 BG3_Quest32 BG3_Quest33 BG3_Quest34 BG3_Quest36 BG3_Quest38 BG3_Quest39 BG3_Quest45 BG3_Quest46 BG3_Quest47 BG3_Quest48 BG3_Quest49'],
  ],
};

/** Gleiche Form wie die ausgewerteten Guides: [{ title, url, ids }], oder null. */
export const listedMissable = (appid) => LISTED[appid]?.map(([title, url, ids]) => ({ title, url, ids: ids.split(' ') })) ?? null;
