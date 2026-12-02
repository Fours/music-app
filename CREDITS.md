# Sound credits

The texture loops in `public/samples/` are made from these recordings. Each was
trimmed to a short stretch, crossfaded into a seamless loop, level-matched,
peak-limited and encoded as AAC by `scripts/prepare-textures.mjs`.

| Texture | Recording | Author | Licence |
| ------- | --------- | ------ | ------- |
| Waves (`waves.m4a`) | [Ocean_coast_04_092025_0659AM](https://freesound.org/s/827530/) | YevgVerh | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Rain (`rain.m4a`) | [Spectrally Matched Rain Ambient - Part 5](https://freesound.org/s/855740/) | ekilyekil | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Wind (`wind.m4a`) | [Looping Gentle Wind Ambience on an Open Desert Plain](https://freesound.org/s/697217/) | dhallcomposer | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Embers, roar (`embers.m4a`) | [fire ambience, flames, crackles, pops, burning](https://freesound.org/s/508110/) | ahriik | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Embers, crackle (`embers-crackle.m4a`) | [Campfire (Position 2)](https://freesound.org/s/681367/) | SKrafft | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Embers, crackle (`embers-crackle.m4a`) | [Pinewood fire pops](https://freesound.org/s/785057/) | YouMightLikeThis | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

Every recording here allows use in a paid app. `src/credits.test.ts` fails if
a licence that doesn't is added, or if a loop or instrument the app ships has no
row here.

## Instruments

The sampled instruments in `public/samples/instruments/` are made from these
recordings by `scripts/prepare-instruments.mjs`, which trims each note, matches
its level and encodes it as AAC.

| Instrument | Notes | Recorded by | Licence |
| ---------- | ----- | ----------- | ------- |
| Piano (`piano/`) | F2 to F6 every 6 semitones, soft and hard | Kyle Willett, for Skyloom | Original recording |
| Harpsichord (`harpsichord/`) | F2 to F6 every 6 semitones | Kyle Willett, for Skyloom | Original recording |
| Rhodes (`rhodes/`) | F2 to F6 every 6 semitones, soft and hard | Kyle Willett, for Skyloom | Original recording |
| Guitar (`guitar/`) | The open strings, E2 to E4 | Kyle Willett, for Skyloom | Original recording |
| Ukulele (`ukulele/`) | The open strings, C4 to A4 | Kyle Willett, for Skyloom | Original recording |
