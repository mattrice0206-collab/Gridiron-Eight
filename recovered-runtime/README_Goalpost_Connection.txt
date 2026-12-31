8-MAN GOALPOST UPRIGHT-TO-BASE CONNECTION

Based on the working v3 special-teams patch.

- Base/stand remains fixed at x=260 (left) and x=2340 (right).
- Upright/support object now uses the same fixed anchor as its base so the
  two pieces meet rather than remaining 40 px apart.
- Existing 8-man gameplay, PAT/conversion, and punt-simulation changes retained.

Validation: JavaScript syntax checked and ZIP integrity checked.
Not verified in-game; confirm the visual upright plane still aligns with the
back-of-end-zone boundary after applying.
