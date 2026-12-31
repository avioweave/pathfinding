import { describe, expect, it } from 'vitest';
import { applyPathPreference } from './preference.ts';

describe('applyPathPreference (documented, unbuilt extension point)', () => {
  it('throws, documenting that the preference layer is not implemented in v1', () => {
    expect(() =>
      applyPathPreference(
        { nodes: new Map(), neighbors: new Map() },
        { preferenceWeight: (_f, _t, base) => base },
      ),
    ).toThrow(/not implemented/);
  });
});
