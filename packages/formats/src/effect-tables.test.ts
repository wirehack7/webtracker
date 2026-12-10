/**
 * The effect conversions of the S3M, IT, Oktalyzer and 669 loaders, command by command:
 * each foreign effect must land on the XM effect (and parameter) that plays the same way,
 * or be dropped when XM has no form for it.
 */
import { describe, expect, it } from 'vitest';
import { convertEffect as s3m } from './s3m.ts';
import { convertEffect as itEffect, convertVolume } from './it.ts';
import { convertEffect as okt } from './okt.ts';
import { convertEffect as six69 } from './669.ts';

const letter = (l: string) => l.charCodeAt(0) - 64;
/** Command (letter or number), parameter, the expected XM effect and parameter, and what it is. */
type Row<C> = [C, number, [number, number], string];
const S = (l: string, info: number) => s3m(letter(l), info);
const I = (l: string, info: number, old = false) => itEffect(letter(l), info, old);

describe('S3M effects', () => {
  it.each([
    ['A', 0x06, [0x0f, 6], 'speed'],
    ['A', 0x00, [0, 0], 'speed 0 is ignored'],
    ['A', 0x40, [0x0f, 31], 'speed is capped below the tempo range'],
    ['B', 0x03, [0x0b, 3], 'position jump'],
    ['C', 0x12, [0x0d, 0x12], 'pattern break keeps the BCD row'],
    ['D', 0x40, [0x0a, 0x40], 'volume slide up'],
    ['D', 0x04, [0x0a, 0x04], 'volume slide down'],
    ['D', 0x44, [0x0a, 0x40], 'both nibbles: up wins'],
    ['D', 0xf3, [0x0e, 0xb3], 'fine slide down'],
    ['D', 0x3f, [0x0e, 0xa3], 'fine slide up'],
    ['D', 0xf0, [0x0a, 0xf0], 'Fx with no step is a plain slide'],
    ['E', 0x20, [0x02, 0x20], 'portamento down'],
    ['E', 0xf2, [0x0e, 0x22], 'fine portamento down'],
    ['E', 0xe2, [0x21, 0x22], 'extra fine portamento down'],
    ['F', 0x20, [0x01, 0x20], 'portamento up'],
    ['F', 0xf2, [0x0e, 0x12], 'fine portamento up'],
    ['F', 0xe2, [0x21, 0x12], 'extra fine portamento up'],
    ['G', 0x10, [0x03, 0x10], 'tone portamento'],
    ['H', 0x48, [0x04, 0x48], 'vibrato'],
    ['I', 0x23, [0x1d, 0x23], 'tremor'],
    ['J', 0x37, [0x00, 0x37], 'arpeggio'],
    ['K', 0x04, [0x06, 0x04], 'vibrato and volume slide'],
    ['L', 0x40, [0x05, 0x40], 'tone portamento and volume slide'],
    ['O', 0x80, [0x09, 0x80], 'sample offset'],
    ['Q', 0x13, [0x1b, 0x13], 'retrigger'],
    ['R', 0x44, [0x07, 0x44], 'tremolo'],
    ['S', 0x11, [0x0e, 0x31], 'glissando'],
    ['S', 0x23, [0x0e, 0x53], 'finetune'],
    ['S', 0x31, [0x0e, 0x41], 'vibrato waveform'],
    ['S', 0x42, [0x0e, 0x72], 'tremolo waveform'],
    ['S', 0x8c, [0x08, 0xcc], 'coarse panning'],
    ['S', 0xb2, [0x0e, 0x62], 'pattern loop'],
    ['S', 0xc3, [0x0e, 0xc3], 'note cut'],
    ['S', 0xd2, [0x0e, 0xd2], 'note delay'],
    ['S', 0xe4, [0x0e, 0xe4], 'pattern delay'],
    ['S', 0xa1, [0, 0], 'stereo control has no XM form'],
    ['T', 0x96, [0x0f, 0x96], 'tempo'],
    ['T', 0x10, [0, 0], 'tempo slides are dropped'],
    ['U', 0x48, [0x04, 0x42], 'fine vibrato at a quarter of the depth'],
    ['U', 0x41, [0x04, 0x41], 'fine vibrato keeps a depth of at least 1'],
    ['U', 0x40, [0x04, 0x40], 'fine vibrato without depth'],
    ['V', 0x30, [0x10, 0x30], 'global volume'],
    ['V', 0x80, [0x10, 0x40], 'global volume is capped at 64'],
    ['X', 0x40, [0x08, 0x80], 'panning 00..80 to 00..FF'],
    ['X', 0x80, [0x08, 0xff], 'full right'],
    ['X', 0xa4, [0, 0], 'surround has no XM form'],
    ['M', 0x20, [0, 0], 'letters S3M does not use are dropped'],
  ] satisfies Row<string>[])('%s %i: %s', (l, info, want) => {
    expect(S(l, info)).toEqual(want);
  });
});

describe('IT effects', () => {
  it('halves vibrato depth unless Old Effects is on', () => {
    expect(I('H', 0x48)).toEqual([0x04, 0x44]);
    expect(I('H', 0x41)).toEqual([0x04, 0x41]);
    expect(I('H', 0x40)).toEqual([0x04, 0x40]);
    expect(I('H', 0x48, true)).toEqual([0x04, 0x48]);
    expect(I('U', 0x48)).toEqual([0x04, 0x41]);
    expect(I('U', 0x48, true)).toEqual([0x04, 0x42]);
  });

  it('writes pattern break rows as XM decimal digits', () => {
    expect(I('C', 0x00)).toEqual([0x0d, 0x00]);
    expect(I('C', 0x10)).toEqual([0x0d, 0x16]);
    expect(I('C', 0xff)).toEqual([0x0d, 0x63]);
  });

  it('swaps the panning slide nibbles and drops fine panning slides', () => {
    expect(I('P', 0x04)).toEqual([0x19, 0x40]);
    expect(I('P', 0x40)).toEqual([0x19, 0x04]);
    expect(I('P', 0xf2)).toEqual([0, 0]);
    expect(I('P', 0x2f)).toEqual([0, 0]);
  });

  it('drops the S commands XM has no form for and converts the rest like S3M', () => {
    for (const info of [0x51, 0x62, 0x73, 0x91, 0xa1]) expect(I('S', info)).toEqual([0, 0]);
    expect(I('S', 0xc3)).toEqual([0x0e, 0xc3]);
    expect(I('S', 0xb0)).toEqual([0x0e, 0x60]);
  });

  it('converts tempo, global and channel volume, panning and drops the rest', () => {
    expect(I('T', 0x80)).toEqual([0x0f, 0x80]);
    expect(I('T', 0x05)).toEqual([0, 0]);
    expect(I('V', 0x80)).toEqual([0x10, 0x40]);
    expect(I('V', 0xff)).toEqual([0x10, 0x40]);
    expect(I('W', 0x40)).toEqual([0x11, 0x20]);
    expect(I('W', 0x30)).toEqual([0x11, 0x20]);
    expect(I('W', 0x03)).toEqual([0x11, 0x02]);
    expect(I('W', 0xf1)).toEqual([0, 0]);
    expect(I('W', 0x1f)).toEqual([0, 0]);
    expect(I('X', 0xc0)).toEqual([0x08, 0xc0]);
    expect(I('M', 0x30)).toEqual([0x16, 0x30]);
    expect(I('M', 0x50)).toEqual([0x16, 0x40]);
    expect(I('N', 0x20)).toEqual([0x17, 0x20]);
    expect(I('Y', 0x44)).toEqual([0, 0]);
    expect(I('Z', 0x10)).toEqual([0, 0]);
    // Shared with S3M.
    expect(I('A', 0x03)).toEqual([0x0f, 3]);
    expect(I('D', 0xf2)).toEqual([0x0e, 0xb2]);
  });

  it('maps every range of the volume column', () => {
    expect(convertVolume(0)).toEqual({ volume: 0x10 });
    expect(convertVolume(65)).toEqual({ volume: 0x90 });
    expect(convertVolume(74)).toEqual({ volume: 0x99 });
    expect(convertVolume(75)).toEqual({ volume: 0x80 });
    expect(convertVolume(85)).toEqual({ volume: 0x70 });
    expect(convertVolume(95)).toEqual({ volume: 0x60 });
    expect(convertVolume(105)).toEqual({ volume: 0, effect: [0x02, 0] });
    expect(convertVolume(115)).toEqual({ volume: 0, effect: [0x01, 0] });
    expect(convertVolume(124)).toEqual({ volume: 0, effect: [0x01, 36] });
    // 125..127 are unused.
    expect(convertVolume(126)).toEqual({ volume: 0 });
    expect(convertVolume(128)).toEqual({ volume: 0xc0 });
    expect(convertVolume(160)).toEqual({ volume: 0xc8 });
    expect(convertVolume(193)).toEqual({ volume: 0xf0, effect: [0x03, 0] });
    expect(convertVolume(202)).toEqual({ volume: 0xff, effect: [0x03, 255] });
    expect(convertVolume(203)).toEqual({ volume: 0xb0 });
    expect(convertVolume(207)).toEqual({ volume: 0xb2 });
    expect(convertVolume(207, true)).toEqual({ volume: 0xb4 });
    expect(convertVolume(213)).toEqual({ volume: 0 });
  });
});

describe('Oktalyzer effects', () => {
  it.each([
    [1, 0x05, [0x01, 0x05], 'portamento down in period is up in pitch'],
    [1, 0x00, [0, 0], 'without a step it does nothing'],
    [2, 0x05, [0x02, 0x05], 'portamento up in period is down in pitch'],
    [2, 0x00, [0, 0], 'without a step it does nothing'],
    [10, 0x37, [0x00, 0x97], 'arpeggio 1 plays its first step downwards'],
    [10, 0x07, [0x00, 0x07], 'arpeggio 1 without a down step'],
    [10, 0xd7, [0x00, 0xb7], 'arpeggio 1 beyond an octave'],
    [10, 0x00, [0, 0], 'arpeggio 1 without steps'],
    [11, 0x37, [0x00, 0x35], 'arpeggio 2 plays its second step downwards'],
    [11, 0x00, [0, 0], 'arpeggio 2 without steps'],
    [12, 0x37, [0x00, 0x37], 'arpeggio 3'],
    [12, 0x00, [0, 0], 'arpeggio 3 without steps'],
    [15, 0x01, [0x0e, 0x00], 'filter on'],
    [15, 0x00, [0x0e, 0x01], 'filter off'],
    [25, 0x02, [0x0b, 0x02], 'position jump'],
    [28, 0x03, [0x0f, 0x03], 'speed'],
    [28, 0x00, [0, 0], 'speed 0 is ignored'],
    [28, 0x40, [0, 0], 'speeds from 32 are ignored'],
    [31, 0x20, [0x0c, 0x20], 'set volume'],
    [31, 0x40, [0x0c, 0x40], 'set full volume'],
    [31, 0x43, [0x0a, 0x03], 'volume slide down'],
    [31, 0x53, [0x0a, 0x30], 'volume slide up'],
    [31, 0x63, [0x0e, 0xb3], 'fine volume down'],
    [31, 0x6f, [0x0e, 0xbe], 'fine volume down, capped'],
    [31, 0x73, [0x0e, 0xa3], 'fine volume up'],
    [31, 0x80, [0, 0], 'other volume commands'],
    [13, 0x01, [0, 0], 'note slides have no ProTracker form'],
  ] satisfies Row<number>[])('%i/%i: %s', (command, param, want) => {
    expect(okt(command, param)).toEqual(want);
  });
});

describe('669 effects', () => {
  it('converts vibrato, speed and the UNIS 669 retrigger', () => {
    expect(six69(4, 0x3, false)).toEqual([0x04, 0x33]);
    expect(six69(5, 0x4, false)).toEqual([0x0f, 0x04]);
    expect(six69(5, 0x0, false)).toEqual([0, 0]);
    expect(six69(7, 0x2, true)).toEqual([0x1b, 0x02]);
    expect(six69(7, 0x2, false)).toEqual([0, 0]);
    expect(six69(3, 0x2, false)).toEqual([0, 0]);
  });
});
