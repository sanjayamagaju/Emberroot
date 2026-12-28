/** Playable runners. `cloth` and `accent` tint the matching materials of runner-<id>.glb. */
export const CHARACTERS = {
  ira: { name: 'Ira', about: 'Relic runner', outfits: [
    { name: 'Saffron', cloth: 0xc98a2b, accent: 0x1f8a80 }, { name: 'Clay', cloth: 0x9c4a30, accent: 0xd9b36a }, { name: 'Moss', cloth: 0x5d6b3a, accent: 0xb5482e }, { name: 'Dusk', cloth: 0x4a4668, accent: 0xd08a4a }] },
  torin: { name: 'Torin', about: 'Bridge builder', outfits: [
    { name: 'Oak', cloth: 0x5b3e28, accent: 0xc9bda2 }, { name: 'Slate', cloth: 0x37454d, accent: 0xa9b3a8 }, { name: 'Rust', cloth: 0x7d3a22, accent: 0x5f6f63 }, { name: 'Pine', cloth: 0x2f4a3a, accent: 0xc7a25a }] },
  zuri: { name: 'Zuri', about: 'River scout', outfits: [
    { name: 'Coral', cloth: 0xb8503a, accent: 0xe0b04c }, { name: 'Lagoon', cloth: 0x1d6f78, accent: 0xe6dcc2 }, { name: 'Ivory', cloth: 0xcfc4a8, accent: 0x9a3d2c }, { name: 'Plum', cloth: 0x5e3050, accent: 0xd99a4a }] },
  bram: { name: 'Bram', about: 'Old mapmaker', outfits: [
    { name: 'Khaki', cloth: 0x8a7a54, accent: 0x7a2f22 }, { name: 'Canvas', cloth: 0xa89a7c, accent: 0x2f5560 }, { name: 'Umber', cloth: 0x54402c, accent: 0xb58a3c }, { name: 'Lichen', cloth: 0x66705a, accent: 0x9b5a34 }] },
};
export const CHARACTER_IDS = Object.keys(CHARACTERS);

/** Saved choice with anything unknown replaced by a valid default. */
export function validChoice(saved) {
  const id = CHARACTERS[saved?.id] ? saved.id : 'ira', outfits = {};
  for (const c of CHARACTER_IDS) outfits[c] = CHARACTERS[c].outfits[saved?.outfits?.[c]] ? saved.outfits[c] : 0;
  return { id, outfits };
}
