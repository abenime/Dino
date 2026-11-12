import { describe, expect, it } from 'vitest';
import { SHARED_AWAKENING_VECTORS } from '../generated/shared-contracts';
import { reduceAwakening, type AwakeningEvent, type AwakeningState } from './reducer';

describe('shared awakening reducer', () => {
  for (const vector of SHARED_AWAKENING_VECTORS.vectors) {
    it(vector.name, () => {
      const actual = reduceAwakening(
        vector.from as AwakeningState,
        vector.event as AwakeningEvent,
      );
      expect(actual).toEqual(vector.expected);
    });
  }
});
