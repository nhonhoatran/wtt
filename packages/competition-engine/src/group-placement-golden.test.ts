import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { groupCodes } from './group-allocation.js';
import { placeGroupsInKnockout } from './group-to-knockout-placement.js';
import { createRng } from './seeded-random.js';

/** SHA-256 of JSON.stringify(positions) captured on the pre-P27b code; 'throws' = the draw is refused. Guards draw replay. */
const HEAD_HASHES: Record<string, string> = {
  '1-1-a': 'throws',
  '1-1-b': 'throws',
  '1-1-c': 'throws',
  '1-2-a': '6c9f8430ad082692f194296b92970f435792e99beec6e2e3f8239d5e99c5569a',
  '1-2-b': '6c9f8430ad082692f194296b92970f435792e99beec6e2e3f8239d5e99c5569a',
  '1-2-c': '6c9f8430ad082692f194296b92970f435792e99beec6e2e3f8239d5e99c5569a',
  '2-1-a': '07795b6c00e2db7346e64a024151cf1d97d86720da0842b477ddf7552fb9bfc6',
  '2-1-b': '07795b6c00e2db7346e64a024151cf1d97d86720da0842b477ddf7552fb9bfc6',
  '2-1-c': '07795b6c00e2db7346e64a024151cf1d97d86720da0842b477ddf7552fb9bfc6',
  '2-2-a': 'c584dbb98848ebae4d6884c8c9cb051e6c30d2fa8763a5ef9e50eb46ade0d3b0',
  '2-2-b': 'c584dbb98848ebae4d6884c8c9cb051e6c30d2fa8763a5ef9e50eb46ade0d3b0',
  '2-2-c': 'c584dbb98848ebae4d6884c8c9cb051e6c30d2fa8763a5ef9e50eb46ade0d3b0',
  '3-1-a': '7cfd104bb0f7aa59fc837f116318ced9294d8df4717224d3703052c89dcc0a68',
  '3-1-b': '7cfd104bb0f7aa59fc837f116318ced9294d8df4717224d3703052c89dcc0a68',
  '3-1-c': '7cfd104bb0f7aa59fc837f116318ced9294d8df4717224d3703052c89dcc0a68',
  '3-2-a': 'd4dac2d3d0604a2463a817fed89e24a76fd75a4ed076e0784e07cb9b059e068c',
  '3-2-b': 'd4dac2d3d0604a2463a817fed89e24a76fd75a4ed076e0784e07cb9b059e068c',
  '3-2-c': '6041766e34cc56d35bd3d3f304d5b3608fd3d70aff2fe2f6d6833e4b600fb5d5',
  '4-1-a': '8d14faac7bc4071b7b60d22a779775eba05af2a38756a549f93765831b391d84',
  '4-1-b': '8d14faac7bc4071b7b60d22a779775eba05af2a38756a549f93765831b391d84',
  '4-1-c': '8d14faac7bc4071b7b60d22a779775eba05af2a38756a549f93765831b391d84',
  '4-2-a': '57eed739fd79887c363a2596527e1588ce44ceebbf880fefeba8e008301d6ebc',
  '4-2-b': '7491cc4675340f5d7f58d887d04408ee8b3b7df6d4ccc6a3caa5f1fec9a6b308',
  '4-2-c': '6846af75a3b2374201cbf9d73c15b732550fe57a211dbb3b0a487d53a83298e0',
  '5-1-a': 'ba437d0c74f9bc2bfde5989d35bafe1c4f0d32a8fc024b1dad8ef0bbc8fca401',
  '5-1-b': '2d476a191bdb4a3f4a5efe17e55df771f1e4d6198f35eadede44590d51f5d387',
  '5-1-c': 'ba437d0c74f9bc2bfde5989d35bafe1c4f0d32a8fc024b1dad8ef0bbc8fca401',
  '5-2-a': '167eaad70db54c942f22ecd4094ea7a6ad20bfe2f2f590302340d1c1d7ea751b',
  '5-2-b': 'f9f8cea3535bd41fa7e666c8991eabed894d6953a03c0e7575f5932b7e8b55bc',
  '5-2-c': 'dff7c7e4bedbaf1ece9fd1a555c03e56338da230b35f1c63ad89c8607cf6e578',
  '6-1-a': 'd53dbffe1ea60004b34205cde0e3d5dc04b95cb4279208119f132e711b484d9a',
  '6-1-b': '32b473dd7a141f0b42e37b617a03470ff53f34160d2fc39edee867f4210b0b41',
  '6-1-c': '36c80eb2fa40e21be8672360879682f9d11be07685c23c736f4aa7881b625832',
  '6-2-a': 'dbfc9fbe6fba69e916f4ed4dc0666fd71a6696bd7b483c4fb10e901e19c0d80e',
  '6-2-b': '053286cf9d1e14527eed0d43a0f407c1028e69882580912de8c2f0b15adb114f',
  '6-2-c': 'e7d663ae85e40fa4ddbd12c8d7c6571adf5440c43d950e6f58899702293938aa',
  '7-1-a': '275ca7a94996a28d408cd0e4e8ca932c96b4fc999159daf146cc9b2d8f13d525',
  '7-1-b': '20c9ea46821f8d59cbff36e6682c393734d66230e1728e2e9e690cd1092ab601',
  '7-1-c': '4ca69a78e2398126b2734fb07dd69dc7b4db53745368e74013064e365e6ec0a3',
  '7-2-a': 'c4f6604ef0c7c45708158cafbb4e0522cf1c591feb3a924f0609b986855b9363',
  '7-2-b': '65e2720529c7216382c38e02e65cc54331a2acd2f1ba64b5f09007b72a964499',
  '7-2-c': 'a13a1946e3d4b5bd7eec55a52bda2c00da81eef14d6a9a2ab951a9b07ebd76ac',
  '8-1-a': '128a9c9eeb4cea7c3105b8dec100cb3841f92d1b8d7457d98eb4ac8ccc3d8bd1',
  '8-1-b': '6b3344955026c5546cdf8ff8e9854285697f8869468cf719b4f01397e5f9b45b',
  '8-1-c': '90bcefe5fe18b28ad848e1b52cbaf37e9c5b89aa8e5215e029b2a1c1fb3fc4c1',
  '8-2-a': '03ca37849913d432028e6e54d26342490c81be51df7983a511b3d58eb9b7f83e',
  '8-2-b': 'ae649a04f1af12848045d7ea72952207b2f110da313a032bed74e3c6cbe13842',
  '8-2-c': '3e886d3125ec64ebb0ee80e732ce8dc5a388e449bf4f7a79bbbb74328065ae42',
};

const hashOf = (groups: number, advance: number, seed: string): string => {
  try {
    const draw = placeGroupsInKnockout({ groupCodes: groupCodes(groups), advancePerGroup: advance, rng: createRng(seed) });
    return createHash('sha256').update(JSON.stringify(draw.positions)).digest('hex');
  } catch {
    return 'throws';
  }
};

describe('group placement replay (1-2 places, no best-placed)', () => {
  it('reproduces every pre-P27b draw byte for byte', () => {
    const actual: Record<string, string> = {};
    for (let g = 1; g <= 8; g++) {
      for (const n of [1, 2]) for (const s of ['a', 'b', 'c']) actual[`${g}-${n}-${s}`] = hashOf(g, n, s);
    }
    expect(actual).toEqual(HEAD_HASHES);
  });
});
