module

/-!
# Parameter sets

The parameter sets of Example, as data. Each record carries the sizes the known-answer-test
runner checks; prove them equal to the specification's tables as the model grows.
-/

@[expose] public section

namespace Example

/-- One parameter set: its name in the reference's KAT directory and its byte sizes. -/
structure ParamSet where
  /-- The parameter set's name, as `KAT_FILES` selects it. -/
  name : String
  /-- Public-key length in bytes. -/
  publicKeyBytes : Nat
  /-- Secret-key length in bytes. -/
  secretKeyBytes : Nat
  /-- Signature length in bytes. -/
  signatureBytes : Nat

/-- Every parameter set of the specification. -/
def allParamSets : List ParamSet := []

end Example
