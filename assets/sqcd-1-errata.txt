# SQCD-1 · Errata record

Published against **SQCD-1 · Settlement Quality Compute Data, Version 1.2**,
issued by PSYCHE, identified by the SHA-256 digest of
`SQCD-1-settlement-quality-compute-data.pdf`:

    6e3a25e0c0bb292c2ec76acca3279cfce9472764bde5a278ab648f0617e14de4

Every entry below is editorial under L6.2: it changes no requirement, and the
version's digest is unchanged. A record armed under Version 1.2 stays armed
under it. L6.3 makes this record part of the standard, and a reader holding
the version without it holds an incomplete document.

## Entries recorded 2026-11-21

### 1 · SQCD-1 in brief, the line for A10

**Defect.** The brief describes A10 as one commitment over A1 through A9. A10
commits the Profile and the digest of its version's text, as Annex 8.1 row 12
and the A10 row of Annex 5 also state.

**Disposition.** Editorial under L6.2, and the standard governs, as the brief
itself states. The line reads: **A10** Standard digest — one commitment over
the Profile and the digest of its version's text, carried in an event that
precedes the window.

## Entries recorded 2026-12-12

### 2 · Annex 6.1 and 7.1.6, the decoy result

**Defect.** Annex 6.1 reports the source's decoy result as two stages of one
test: round-trip time alone rejecting nine of eleven named decoys, and a
consensus fit then rejecting all eleven. The last sentence of 7.1.6 says that
round-trip time alone left two of eleven decoys standing. The source [ATC]
reports three location measurements and presents no two of them as stages of
one test.

- Against the intersection of speed-of-light disks measured to 30 of 48
  anchored vantage points, on a device the source does not name, its text
  counts eleven decoys with nine rejected. Its Table 4 lists the claimed site,
  Sofia, and ten decoys: nine are rejected and Reykjavik is accepted. The text
  reports a single false accept, resolved by colocation and autonomous-system
  evidence.
- On the B200, a consensus fit discards one of 169 responding probes, and the
  remaining 168 reject eleven of eleven decoys. The source describes no
  consensus fit for the disk-intersection measurement above.
- On the V100, 167 landmarks reject eleven of eleven decoys.

**Disposition.** Editorial under L6.2: the correction changes no requirement,
so 7.1.6 still requires the consensus fit and 7.1.3 still requires the
landmark and decoy sets to be named before the reading. In Annex 6.1, the
two paragraphs that begin "The decoy result, at both of its stages" read:

> **The decoy result.** The source reports three location measurements.
> Against the speed-of-light disks measured to 30 of 48 anchored vantage
> points, nine named decoy datacentre locations are rejected and one remains
> acceptable alongside the claimed site until colocation and autonomous-system
> evidence resolves it; the source's text counts eleven decoys, and its table
> lists ten. On the B200, all eleven decoys are rejected after the consensus
> fit, which discards a probe reporting a physically impossible
> sub-millisecond round trip from a distant registered location. On the V100,
> 167 landmarks reject all eleven.
>
> MP-07 requires the consensus fit, and 7.1.6 states it.

The last sentence of 7.1.6 reads: In the source's disk-intersection
measurement, one named decoy remained acceptable alongside the claimed site
until colocation and autonomous-system evidence resolved it (Annex 6).
