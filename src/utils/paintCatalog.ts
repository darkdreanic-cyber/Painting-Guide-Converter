// A catalogue of widely used Citadel paints, so a paint Gemini names is filed under the
// right range and finish and always gets the same swatch, whichever video it came from.
// Swatches are approximations of how the paint looks dry, not manufacturer values: they
// are for telling paints apart at a glance, not for colour matching.
import type { PaintFinish } from '../types/paintingGuide.ts';

export interface KnownPaint {
  name: string;
  brand: string;
  range: string;
  finish: PaintFinish;
  hexColor: string;
}

const METALLIC = new Set([
  'Balthasar Gold', 'Leadbelcher', 'Retributor Armour', 'Screaming Bell', 'Warplock Bronze',
  'Iron Hands Steel', 'Iron Warriors', 'Runelord Brass', 'Auric Armour Gold', 'Brass Scorpion',
  "Gehenna's Gold", 'Hashut Copper', 'Ironbreaker', 'Liberator Gold', 'Runefang Steel',
  'Skullcrusher Brass', 'Stormhost Silver', 'Sycorax Bronze', 'Necron Compound', 'Golden Griffon',
]);

/** Range, then "Name #RRGGBB" entries separated by semicolons. */
const CITADEL: Record<string, string> = {
  Base:
    "Abaddon Black #231F20; Averland Sunset #FBB81C; Balthasar Gold #A47552; Barak-Nar Burgundy #451636; Bugman's Glow #804C43; Caledor Sky #366699; Caliban Green #003D15; Castellan Green #264715; Catachan Fleshtone #442B25; Celestra Grey #8BA3A3; Corax White #FFFFFF; Corvus Black #171314; Daemonette Hide #655F81; Death Guard Green #6D774D; Death World Forest #556229; Dryad Bark #2B2A24; Gal Vorbak Red #4B213C; Grey Seer #A2A5A7; Incubi Darkness #082E32; Ionrach Skin #D1A570; Iron Hands Steel #A0A7A9; Iron Warriors #5F5E5A; Jokaero Orange #ED3814; Kantor Blue #02134E; Khorne Red #650001; Leadbelcher #888D8F; Lupercal Green #002C2B; Macragge Blue #0D407F; Mechanicus Standard Grey #39484A; Mephiston Red #960C09; Morghast Bone #C0A973; Mournfang Brown #490F06; Naggaroth Night #3B2B50; Night Lords Blue #002B5C; Nocturne Green #162A29; Phoenician Purple #440052; Rakarth Flesh #9C998D; Ratskin Flesh #A86648; Retributor Armour #C39E5A; Rhinox Hide #462F30; Runelord Brass #B6A89A; Screamer Pink #7A0E44; Screaming Bell #C16F45; Steel Legion Drab #584E2D; Stegadon Scale Green #06455D; The Fang #405B71; Thousand Sons Blue #00506F; Waaagh! Flesh #0B3B36; Warplock Bronze #927D7B; Wraithbone #DBD1B2; XV-88 #6C4811; Zandri Dust #988E56",
  Layer:
    "Administratum Grey #989C94; Ahriman Blue #00708A; Alaitoc Blue #2F4F85; Altdorf Guard Blue #2D4696; Auric Armour Gold #E8BC6D; Baharroth Blue #58C1CD; Balor Brown #8B5910; Baneblade Brown #8F7C68; Bestigor Flesh #D38A57; Bloodreaver Flesh #6A4848; Blue Horror #A2BAD2; Brass Scorpion #B7885F; Cadian Fleshtone #C77958; Calgar Blue #2A497F; Dark Reaper #354D4C; Dawnstone #697068; Deathclaw Brown #AF634F; Dechala Lilac #B598C9; Deepkin Flesh #8B9E9B; Doombull Brown #570003; Dorn Yellow #FFF55A; Elysian Green #6B8C37; Emperor's Children #B74073; Eshin Grey #484B4E; Evil Sunz Scarlet #C01411; Fenrisian Grey #6D94B3; Fire Dragon Bright #F4874E; Flash Gitz Yellow #FFF300; Flayed One Flesh #EEC483; Fulgrim Pink #F3ABCA; Gauss Blaster Green #7FC1A5; Gehenna's Gold #DBA674; Genestealer Purple #7658A5; Gorthor Brown #5F463F; Hashut Copper #B77647; Hoeth Blue #4C78AF; Ironbreaker #A1A6A9; Kabalite Green #008962; Kakophoni Purple #8869AE; Karak Stone #B7945C; Kislev Flesh #D1A570; Krieg Khaki #BBBB7F; Liberator Gold #D3B587; Loren Forest #486C25; Lothern Blue #2C9BCC; Lugganath Orange #F69B82; Moot Green #3DAF44; Nurgling Green #7E975E; Ogryn Camo #9DA94B; Pallid Wych Flesh #CACCBB; Pink Horror #8E2757; Runefang Steel #C3CACE; Russ Grey #507085; Screaming Skull #B9C099; Skarsnik Green #588F6B; Skavenblight Dinge #45413B; Skrag Brown #8B4806; Skullcrusher Brass #F1C78E; Slaanesh Grey #8B8893; Sons of Horus Green #00545E; Sotek Green #0B6371; Squig Orange #A74D42; Stormhost Silver #BBC6C9; Stormvermin Fur #6D655F; Straken Green #597F1C; Sybarite Green #17A166; Sycorax Bronze #CBB394; Tallarn Sand #A07409; Tau Light Ochre #BC6B10; Teclis Blue #3877BF; Temple Guard Blue #239489; Thunderhawk Blue #396A70; Troll Slayer Orange #F16C23; Tuskgor Fur #863231; Ulthuan Grey #C4DDD5; Ungor Flesh #D1A560; Ushabti Bone #ABA173; Vulkan Green #223C2E; Warboss Green #317E57; Warpfiend Grey #66656E; Warpstone Glow #0F702A; Wazdakka Red #880804; White Scar #FFFFFF; Wild Rider Red #E82E1B; Word Bearers Red #620104; Xereus Purple #47125A; Yriel Yellow #FFD900; Zamesi Desert #D89D1B",
  Shade:
    'Agrax Earthshade #5A573F; Athonian Camoshade #6D8E44; Biel-Tan Green #1BA169; Carroburg Crimson #A82A70; Casandora Yellow #FECA66; Coelia Greenshade #0E7F78; Drakenhof Nightshade #125899; Druchii Violet #7A468C; Fuegan Orange #C77E4D; Nuln Oil #14100E; Reikland Fleshshade #CA6C4D; Seraphim Sepia #D7824B',
  Contrast:
    'Aethermatic Blue #A6D5DD; Aggaros Dunes #C9AD5F; Akhelian Green #1A7F86; Apothecary White #E3E7E8; Basilicanum Grey #6E6E6E; Black Templar #0D0D0D; Blood Angels Red #C01411; Creed Camo #54632B; Cygor Brown #3D2A1E; Dark Angels Green #14472D; Darkoath Flesh #9C6B55; Flesh Tearers Red #9B1F1A; Fyreslayer Flesh #B76447; Gore-Grunta Fur #7B3F1D; Gryph-Charger Grey #5E7C8F; Gryph-Hound Orange #D4571C; Guilliman Flesh #D3A28B; Iyanden Yellow #EFA708; Leviadon Blue #1E3A5F; Magos Purple #9C5A8A; Militarum Green #7A7C3C; Nazdreg Yellow #B8860B; Ork Flesh #4F7A2A; Plaguebearer Flesh #C9C78D; Shyish Purple #5B3A6E; Skeleton Horde #C9A765; Snakebite Leather #9A5B25; Space Wolves Grey #7A93AB; Talassar Blue #1E5AA8; Terradon Turquoise #1A6E67; Ultramarines Blue #3B5CA9; Volupus Pink #9E2A5B; Warp Lightning #2E8B32; Wyldwood #4D3B2E',
  Technical:
    "Armageddon Dust #D3A907; Astrogranite #757679; Blood for the Blood God #67080B; Lahmian Medium #E8E8E8; Martian Ironearth #C15A4B; Nihilakh Oxide #6BB5A1; Nurgle's Rot #9B8F22; Ryza Rust #EC631A; Soulstone Blue #004EFA; Spiritstone Red #C5211F; Stirland Mud #492B00; Tesseract Glow #47AE21; Typhus Corrosion #3B342E; Valhallan Blizzard #FFFFFF; Waystone Green #00823B",
  Dry:
    'Etherium Blue #A2BAD2; Golden Griffon #A99058; Hexos Palesun #FFF25A; Longbeard Grey #CEDEDF; Necron Compound #828B8E; Praxeti White #FFFFFF; Terminatus Stone #BDB192; Tyrant Skull #CDC586',
};

const RANGE_FINISH: Record<string, PaintFinish> = {
  Shade: 'Wash / Shade',
  Contrast: 'Contrast / Speedpaint',
  Technical: 'Technical',
};

/**
 * A paint name as it is compared: lower case, American spellings made British, and
 * punctuation, brand names and range words dropped. "Citadel Retributor Armor (Base)"
 * and "retributor armour" are the same paint.
 */
export function paintKey(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/\([^)]*\)/g, ' ')
    .replaceAll(/[’'`!.]/g, '')
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .replaceAll(/\b(citadel|colour|color|games workshop|gw|base|layer|shade|contrast|technical|dry|paint)\b/g, ' ')
    .replaceAll(/\barmor\b/g, 'armour')
    .replaceAll(/\bgray\b/g, 'grey')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

/**
 * A name squeezed to its letters and digits, for telling near-misses apart: a
 * transcript writes "Agrax Earth Shade" and "Baelor Brown" for Agrax Earthshade and
 * Balor Brown.
 */
function compactKey(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/\([^)]*\)/g, ' ')
    .replaceAll(/\b(citadel|colour|color|games workshop|gw|paint)\b/g, ' ')
    .replaceAll(/\barmor\b/g, 'armour')
    .replaceAll(/\bgray\b/g, 'grey')
    .replaceAll(/[^a-z0-9]+/g, '');
}

/** How many letters must be added, dropped or swapped to turn one word into the other, or `limit + 1` if more than `limit`. */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) {return limit + 1;}
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    // Every way through this row is already too far.
    if (best > limit) {return limit + 1;}
    previous = row;
  }
  return previous[b.length];
}

const KNOWN = new Map<string, KnownPaint>();
const KNOWN_COMPACT = new Map<string, KnownPaint>();
for (const [range, list] of Object.entries(CITADEL)) {
  for (const entry of list.split(';')) {
    const match = /^(.*) (#[0-9A-F]{6})$/.exec(entry.trim());
    if (!match) {continue;}
    const [, name, hexColor] = match;
    const paint: KnownPaint = {
      name,
      brand: 'Citadel',
      range,
      finish: METALLIC.has(name) ? 'Metallic' : (RANGE_FINISH[range] ?? 'Matte'),
      hexColor,
    };
    KNOWN.set(paintKey(name), paint);
    KNOWN_COMPACT.set(compactKey(name), paint);
  }
}

/** How many paints the catalogue holds. */
export const KNOWN_PAINT_COUNT = KNOWN.size;

/**
 * The catalogue's entry for a paint, if it has one. A paint Gemini gave to another
 * maker is left alone: other ranges reuse some of these names.
 */
export function findKnownPaint(name: string, brand?: string): KnownPaint | undefined {
  const maker = (brand ?? '').trim().toLowerCase();
  const unstated = maker === '' || maker === 'other' || maker === 'unknown';
  if (!unstated && !/citadel|games workshop|\bgw\b/.test(maker)) {return undefined;}
  return KNOWN.get(paintKey(name)) ?? nearestKnownPaint(name);
}

/**
 * The catalogue paint a misheard or misspelt name most likely means: the same letters
 * with different spacing, or two letters out (one in a short name, three in a long one). Only when
 * exactly one paint is that close; a name near two paints is left as it is.
 */
function nearestKnownPaint(name: string): KnownPaint | undefined {
  // Range words are part of some names ("Agrax Earthshade") and a label on others
  // ("Macragge Blue Base"), so both readings are tried.
  for (const key of new Set([compactKey(name), paintKey(name).replaceAll(' ', '')])) {
    if (key.length < 6) {continue;}
    const exact = KNOWN_COMPACT.get(key);
    if (exact) {return exact;}
    const limit = key.length <= 6 ? 1 : key.length <= 14 ? 2 : 3;
    let best: KnownPaint | undefined;
    let bestDistance = limit + 1;
    let tied = false;
    for (const [candidate, paint] of KNOWN_COMPACT) {
      const distance = editDistance(key, candidate, limit);
      if (distance < bestDistance) {
        best = paint;
        bestDistance = distance;
        tied = false;
      } else if (distance === bestDistance && distance <= limit && paint !== best) {
        tied = true;
      }
    }
    if (best && !tied) {return best;}
  }
  return undefined;
}

/** True when `name` is how the catalogue spells one of its paints, give or take case, brand and range words. */
export function isKnownSpelling(name: string): boolean {
  return KNOWN.has(paintKey(name));
}

/** Every paint name in the catalogue, for telling a model how they are spelled. */
export const KNOWN_PAINT_NAMES: ReadonlyArray<string> = Array.from(KNOWN.values(), (paint) => paint.name);
