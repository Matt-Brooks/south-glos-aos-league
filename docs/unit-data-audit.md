# Unit data audit: `opengameproject/aos-data`

Audited on 21 November 2026 at commit `bce805b` (18 November 2026). The clone is in the gitignored `.scratch/aos-data` folder. No third-party data files were copied into this repo, and the app was not changed.

This report is a technical audit and is not legal advice.

> **Owner decision, 21 November 2026:** the project owner chose to load and show stats, weapons, abilities and keywords, accepting the risk. This overrides the Hold and No-go recommendations in section 7. At that date the source still had no licence, and the conditions in section 7 had not been met. The site's attribution footer says the source states no licence.

## Summary

**Recommendation: partial-go, conditional on permission.**

| Question | Finding |
|---|---|
| Format | BattleScribe XML: 137 `.cat` catalogues and 1 `.gst` game system, 27.8 MB |
| Edition and points | Age of Sigmar 4th edition, with points matching General's Handbook 2026-27 |
| Last updated | 18 November 2026 |
| Licence | **None.** There is no licence file, no GitHub licence and no statement about Games Workshop IP |
| Name match | **117 of 117** unit names: 116 exact and 1 after normalising |
| Points match | **48 of 48** units on lists from September 2026 onward, and 111 of 244 on earlier lists |
| History | 7 commits over 5 days, with no tags or releases |
| Sigdex `Data Version` | **Cannot be matched** |

The data is technically an excellent fit. The blocker is rights: nothing grants permission to reuse it, and it includes about 972,000 characters of rules text. Do not publish its stats or rules until the conditions in section 7 are met.

## 1. Repo structure and data organisation

Everything is in a flat root folder. The README describes "Community data files for AoS 4th edition army lists" in the BattleScribe XML format.

| Files | Count | Purpose |
|---|---:|---|
| `Age of Sigmar 4.0.gst` | 1 | Core rules, shared units, keywords, cost types, profile types and battle pack force entries |
| Main faction catalogues | 27 | Faction rosters, including the points for each unit |
| `* - Library.cat` | 28 | Unit definitions: profiles, weapons, abilities and keywords |
| Legends catalogues | 13 | Legends content |
| Path to Glory catalogues | 3 | Narrative play |
| `Lores.cat` | 1 | Shared spell, prayer and manifestation lores |
| `Regiments of Renown.cat` | 1 | Shared Regiments of Renown |
| Other catalogues | 64 | Mainly Armies of Renown |

How each kind of data is stored:

| Data | Where it is | Count |
|---|---|---:|
| Units | `selectionEntry type="unit"`, mostly in Library catalogues | 1,148 distinct names |
| Unit stats (Move, Health, Save, Control) | `profile typeName="Unit"` | 1,084 |
| Melee weapons | `profile typeName="Melee Weapon"` | 1,903 |
| Ranged weapons | `profile typeName="Ranged Weapon"` | 511 |
| Abilities | `profile typeName="Ability (...)"` | 5,183 |
| Ability effect text | `characteristic name="Effect"` | 5,180 fields, about 972,000 characters |
| Keywords | `categoryEntry` in the game system, linked by `categoryLink` | 195 |
| Points | `cost name="pts"` | 3,504 entries |
| Heroic traits and artefacts | `selectionEntryGroup` | 160 and 169 groups |
| Monstrous traits | `selectionEntryGroup` | 9 groups |
| Spell, prayer and manifestation lores | `selectionEntryGroup` | 110, 69 and 88 groups |
| Battle formations | `selectionEntryGroup` | 27 groups |
| Battle tactics | `profile typeName="Battle Tactic Card"` | 12 cards, including all 11 used in our lists |

Details an importer must handle:

- **Points are on links, not units.** A unit's definition has no cost. The cost sits on the `entryLink` in each faction or Army of Renown catalogue.
- **Reinforced doubles the cost** through 995 `multiply by 2` modifiers.
- **Points can differ by catalogue.** 11 unit names have different values in different catalogues, so the Army of Renown catalogue must take priority where one applies.
- **Some costs are conditional.** 133 modifiers set a cost to 0 under particular force types.
- **Only one points value is held per unit.** The files do not keep older handbook points, even though they still include older handbook force entries.
- **Units can live outside their faction's filename.** Five of our Kruleboyz units are not in a catalogue starting with "Kruleboyz".

## 2. Edition, handbook and last update

- **Edition:** Age of Sigmar 4th edition. The game system is named `AoS 4.0` at revision 106.
- **Handbook:** the current force entry is marked `✦ General's Handbook 2026-27`. Entries for 2024-25 and 2025-26 remain.
- **Evidence for 2026-27 points:** every unit on our six lists from 26 September to 17 November 2026 matches the data.
- **Last updated:** 18 November 2026, with commits for the "Nov 18 rules update", a Regiment of Renown points change and a Khazalite Holds supplement.
- **Gap in metadata:** the publications list names General's Handbook 2024-25 but has no publication entry for 2025-26 or 2026-27, so the handbook must be inferred from the force entries.

## 3. Licence and restrictions

**The repo has no licence.**

- There is no `LICENSE`, `COPYING` or `NOTICE` file.
- GitHub reports no licence, and its licence endpoint returns 404.
- The README grants no permission. It only explains that apps can load the files.
- There are no mentions of "copyright", "licence", "trademark", "Games Workshop", "not affiliated" or "permission" in any file or commit message.

Without a licence, copyright law's default applies, so the absence of a licence should not be read as permission to copy, adapt or republish.

**Games Workshop IP.** The repo says nothing about it, but the content is clearly derived from Games Workshop products. It contains unit names, stats, weapon profiles and about 5,180 ability effect texts.

**Unverified:** Games Workshop's official [Intellectual Property Policy](https://www.warhammer.com/shop/Intellectual-Property-Policy) could not be read during this audit, because the site refused automated requests. A [forum quotation of the policy](https://www.dakkadakka.com/dakkaforum/posts/blog/799841.page) says fan sites must not post or display rules or stats copied from official material. [PC Gamer's coverage](https://pcgamer.com/games-workshop-is-trying-to-shut-down-fan-animations) describes fan websites as allowed when they are not-for-profit and clearly unofficial. These sources are secondary and mostly from 2021, so **read the current policy directly before deciding**. If the quoted rule still applies, it directly affects hover stats.

**Provenance is unclear:**

- The owner account and the repo were both created on 14 November 2026.
- The first commit added 410,728 lines, while catalogue revision numbers reach 88. This suggests the data has earlier history somewhere else.
- Open issue #1 says: "I see you removed references to BSData and AoS". No file or commit mentions BSData, so this is an unverified claim. If true, the original project's terms may also matter.

## 4. Name-matching test

The test used every distinct unit name in the 37 lists in the Neon dev database, including units inside Regiments of Renown.

| Result | Units | Share |
|---|---:|---:|
| Exact match | 116 | 99.1% |
| Match after normalising case, punctuation and plurals | 1 | 0.9% |
| **Total matched** | **117** | **100%** |
| Unmatched | 0 | 0% |

The one normalised match is `Droggz Da Sunchompa`, which the data spells `Droggz da Sunchompa`.

There are no unmatched names, so no closest candidates are needed.

Five exact matches are outside a catalogue named for the unit's faction: `Ardboyz`, `Brute Ragerz`, `Brutes (Scourge of Aqshy)`, `Tuskboss on Maw-grunta` and `Warchanter`. All five are in our Kruleboyz list.

## 5. Points comparison

The comparison covers 292 unit entries across all 37 lists. To compare like with like, Reinforced units (46) were halved and enhancement costs already included in a unit's points were removed. The two Regiment of Renown rows were skipped because the regiment is costed as a whole.

**Differences before September 2026 are expected.** The data holds current points, while those lists used the points of their time. They are not errors in either source.

### By handbook period

| Period | Compared | Equal | Share | Ours higher | Ours lower | Average difference |
|---|---:|---:|---:|---:|---:|---:|
| 2025-26 lists | 244 | 111 | 45% | 89 | 44 | 29.9 pts |
| 2026-27 lists | 48 | 48 | **100%** | 0 | 0 | none |

### By list month

| Month | Compared | Equal | Share | Ours higher | Ours lower | Average difference |
|---|---:|---:|---:|---:|---:|---:|
| Nov 2025 | 32 | 9 | 28% | 13 | 10 | 21.3 |
| Dec 2025 | 15 | 8 | 53% | 6 | 1 | 24.3 |
| Jan 2026 | 37 | 22 | 59% | 11 | 4 | 24.7 |
| Feb 2026 | 47 | 21 | 45% | 22 | 4 | 33.5 |
| Mar 2026 | 42 | 13 | 31% | 13 | 16 | 31.7 |
| Apr 2026 | 17 | 6 | 35% | 7 | 4 | 35.5 |
| May 2026 | 36 | 22 | 61% | 10 | 4 | 32.1 |
| Jun 2026 | 18 | 10 | 56% | 7 | 1 | 40.0 |
| Sep 2026 | 14 | 14 | 100% | 0 | 0 | none |
| Nov 2026 | 34 | 34 | 100% | 0 | 0 | none |

Average difference covers only the units that differ.

### By list date

| Date | Faction | List | Compared | Equal |
|---|---|---|---:|---:|
| 2025-11-21 | Gloomspite Gitz | Gsg | 8 | 4 |
| 2025-11-21 | Soulblight Gravelords | Random Bullshit Go | 7 | 2 |
| 2025-11-29 | Cities of Sigmar | Horses and guns, always funs | 9 | 0 |
| 2025-11-29 | Helsmiths of Hashut | Very dangerous over short distances | 8 | 3 |
| 2025-12-01 | Soulblight Gravelords | 1000 Infantry | 6 | 4 |
| 2025-12-08 | Stormcast Eternals | Very Silly Very Dragons Very 1k | 3 | 0 |
| 2025-12-19 | Stormcast Eternals | Ruination crew | 6 | 4 |
| 2026-01-07 | Helsmiths of Hashut | HoH 1250 | 9 | 6 |
| 2026-01-07 | Soulblight Gravelords | It's a kind of magic | 7 | 3 |
| 2026-01-07 | Stormcast Eternals | Vanguard Liberation Front | 8 | 7 |
| 2026-01-28 | Lumineth Realm-lords | LRL 1500 | 6 | 1 |
| 2026-01-28 | Stormcast Eternals | All wings and no dragon | 7 | 5 |
| 2026-02-12 | Sons of Behemat | All I got | 5 | 0 |
| 2026-02-12 | Stormcast Eternals | Manifesting my dreams | 8 | 7 |
| 2026-02-19 | Sons of Behemat | Me and Da Boyz | 4 | 0 |
| 2026-02-19 | Soulblight Gravelords | The Vhrorn Redemption 2K | 9 | 4 |
| 2026-02-27 | Helsmiths of Hashut | The \<Manifest\> Stocky Market Crashers (2k) | 12 | 7 |
| 2026-02-27 | Stormcast Eternals | Hexadrake | 9 | 3 |
| 2026-03-11 | Sons of Behemat | Takin' the kids to da pool | 7 | 0 |
| 2026-03-12 | Lumineth Realm-lords | Enlightener? I barely know her | 8 | 3 |
| 2026-03-20 | Helsmiths of Hashut | The \<Manifest\> Stocky Market Crashers (2k) | 12 | 7 |
| 2026-03-20 | Lumineth Realm-lords | Enlightener? I barely know her | 8 | 3 |
| 2026-03-20 | Sons of Behemat | Takin' da kids fightin | 7 | 0 |
| 2026-04-27 | Helsmiths of Hashut | Stout-standing Citizens | 10 | 6 |
| 2026-04-27 | Sons of Behemat | Beastie Besties | 7 | 0 |
| 2026-05-10 | Sons of Behemat | Daddies not ere | 5 | 0 |
| 2026-05-10 | Stormcast Eternals | Something funny about giants | 10 | 9 |
| 2026-05-20 | Helsmiths of Hashut | AoR but with 3 Dominators as I don't have enough Cohorts | 12 | 7 |
| 2026-05-20 | Maggotkin of Nurgle | Rotbringers | 9 | 6 |
| 2026-06-22 | Helsmiths of Hashut | Forgehost v2 | 13 | 9 |
| 2026-06-22 | Sons of Behemat | Even I don't know what I'm planning | 5 | 1 |
| 2026-09-26 | Hedonites of Slaanesh | Son of Slaanesh | 8 | 8 |
| 2026-09-27 | Sons of Behemat | New Book Who Dis | 6 | 6 |
| 2026-11-05 | Kruleboyz | The Power of Friendship (and Violence) | 11 | 11 |
| 2026-11-05 | Sons of Behemat | Bew Nook Dho Wis (the remix) | 6 | 6 |
| 2026-11-17 | Hedonites of Slaanesh | Shalaxi | 7 | 7 |
| 2026-11-17 | Soulblight Gravelords | Q4 Bones | 10 | 10 |

**Implication:** our lists remain the record of what each unit cost when played. Imported current points must never overwrite them.

## 6. Version and history

- **Tags and releases:** none.
- **Branches:** `main` only.
- **Commits:** 7, all between 14 and 18 November 2026, from one author.
- **Update frequency:** the repo is too new to establish a pattern. It did receive updates on 18 November labelled as that day's rules update.
- **Points history:** only 1 points line has changed in the whole history, a Regiment of Renown change. The repo cannot show how points moved before 14 November 2026.

### Ten sample units

The repo's value did not change across any commit. Our lists show a much longer history. Dates are when a value first appears in our lists, which may be later than the real change.

| Unit | Repo, all 7 commits | Values seen in our lists |
|---|---:|---|
| Mancrusher Gargant | 140 | 120 (Feb 2026), 140 (Sep 2026) |
| Warstomper Mega-Gargant | 390 | 460 (Feb), 450 (Apr), 390 (Sep 2026) |
| King Brodd | 430 | 540 (Feb), 520 (Apr), 430 (Sep 2026) |
| Liberators | 90 | 90 (Dec 2025) |
| Reclusians | 140 | 140 (Dec 2025) |
| Infernal Cohort with Hashutite Spears | 90 | 110 (Nov 2025), 100 (Apr 2026) |
| Dominator Engine with Bane Maces | 140 | 170 (Nov 2025), 160 (Feb 2026) |
| Blood Knights | 210 | 220 (Nov 2025) |
| Vargheists | 120 | 120 (Nov 2025) |
| Vanari Bladelords | 140 | 150 (Jan 2026) |

### Matching Sigdex `Data Version` numbers

**These cannot currently be matched**, for three reasons:

1. **We no longer have the numbers.** `data/reference_list_parser.py` discards the `Data Version:` line, and it does not appear in any imported data file.
2. **Catalogue revisions are not a usable equivalent.** No catalogue is at revision 34, and there is no evidence the two numbering systems are related.
3. **Revision numbers do not track commits.** None of the 6 commits after the first changed a `revision` value, including those that changed content.

### Planning the refresh

Hover stats will be current-only, so full history is not needed. If ingestion goes ahead:

- Record the source commit SHA and import date with each snapshot.
- Detect changes by comparing commit SHAs or file hashes, not `revision` values.
- Review a change summary before applying it, showing units added or removed and points changed.
- Keep the `Data Version` line when parsing future Sigdex lists, in case it becomes useful.

## 7. Recommendation

### Partial-go, conditional on permission

| Use | Decision | Reason |
|---|---|---|
| Keep the clone local for audits | **Go** | Nothing is republished |
| Import unit names, factions, hero keywords and current points | **Conditional go** | Very high match quality and the lowest rights exposure, but still needs a decision on the missing licence |
| Show unit stats and weapon profiles on hover | **Hold** | This is the use most likely to conflict with the reported Games Workshop policy |
| Import or show ability, spell or prayer text | **No-go** | It is the most clearly copyrighted content, with no permission to reuse it |
| Replace points in our historical lists | **No-go** | It would falsify what was played |

### Conditions before any ingestion

1. **Read Games Workshop's current IP policy** directly.
2. **Ask the repo owner** for a licence or written permission, and where the data came from. Issue #1 is an existing thread on provenance.
3. **Decide who can see the site.** A public site carries more exposure than one limited to the four players, although restricting access does not itself grant any rights.

If permission is not available, a safer alternative is to show names, points from our own lists and a link to the official Warhammer app or rules.

### Effort estimate

These estimates cover build and test time and exclude waiting for permission.

| Phase | Scope | Estimate |
|---|---|---:|
| 1 | BattleScribe parser with catalogue priority, Reinforced and modifier handling | 1 day |
| 2 | Schema and importer for names, factions, keywords and current points | 0.5-1 day |
| 3 | Refresh script with commit pinning and a change report | 0.5-1 day |
| **Minimal ingestion** | **Phases 1-3** | **2-3 days** |
| 4, only if cleared | Stats and weapons on hover, mobile-friendly | +1-2 days |
| 5, only if cleared | Abilities and rules text | +1-2 days |

The main technical risks are catalogue priority, conditional modifiers and the source repo disappearing or changing without notice. Snapshotting at a pinned commit reduces the last risk, but only if keeping a copy is permitted.
