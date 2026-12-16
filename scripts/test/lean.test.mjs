import test from 'node:test';
import assert from 'node:assert/strict';
import { declarations, declarationLine, stripLeanComments } from '../lib/lean.mjs';

const src = `namespace Assay
/-- theorem card in a doc comment -/
namespace FixedWeight
theorem card : 1 = 1 := rfl
end FixedWeight
-- theorem ghost : True := trivial
section
variable (n : Nat)
namespace SparseChallenge
theorem card : 2 = 2 := rfl
end SparseChallenge
end
noncomputable def RandomBytes.ofExpansion := 0
end Assay
`;

test('full names follow namespaces, and comments are not declarations', () => {
  const d = declarations(src);
  assert.equal(d.get('Assay.FixedWeight.card'), 4);
  assert.equal(d.get('Assay.SparseChallenge.card'), 10);
  assert.equal(d.get('Assay.RandomBytes.ofExpansion'), 13);
  assert.equal(declarationLine(src, 'Assay.ghost'), 0);
  assert.equal(declarationLine(src, 'Assay.card'), 0, 'a name is matched in full, not by its last part');
});

test('comment stripping keeps line numbers', () => {
  assert.equal(stripLeanComments(src).split('\n').length, src.split('\n').length);
});
