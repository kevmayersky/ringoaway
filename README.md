# RingoAway

Attempts at finding silence from tinnitus: open tools for **tailor-made notched music** for tonal tinnitus, music with
a band around the listener's tinnitus pitch removed, as introduced by Okamoto, Stracke, Stoll and Pantev (PNAS, 2010)
and developed by Stein, Wunderlich and colleagues in Münster.

This is the signal-processing and matching core of the hearing filter in Sparrow Chirp (web and iPhone), which uses
this repository directly: there is one copy of this code. It is shared so that researchers, and anyone else, can
inspect, test and reuse it.

> **Not a medical device.** This code has not been evaluated by any regulator. It implements a sound-therapy method
> whose effect in trials was small. It is not a cure, and nothing here is medical advice.

## Use it

**TypeScript / JavaScript** (npm, from GitHub):

```bash
npm install github:kevmayersky/ringoaway#v0.1.0
```

```ts
import { designHearingFilter } from 'ringoaway';
const sections = designHearingFilter(ctx.sampleRate, 6000, 1)!; // 6 kHz, 1 octave
const nodes = sections.map(({ b, a }) => ctx.createIIRFilter(b, a));
nodes.reduce((prev, node) => (prev.connect(node), node), source as AudioNode).connect(ctx.destination);
```

**Swift** (Swift Package Manager): add `https://github.com/kevmayersky/ringoaway`, product `RingoAway`.

```swift
import RingoAway
let sections = HearingNotchDesign.filter(sampleRate: 48000, frequencyHz: 6000, widthOctaves: 1, edgeLift: false)
```

## What is in it

| Path | What |
|---|---|
| `src/notch.ts` | The notch (order-8 Butterworth band-stop), the optional **edge lift**, the optional **rebalance**, and `hearingNotchResponseDb` to measure any cascade |
| `src/findMyTone.ts` | The guided pitch match ("Find my tone") as a pure state machine |
| `src/progress.ts` | The weekly loudness check-in's week, the trials' **stop rule**, and a re-match reminder |
| `src/previewMusic.ts` | An 8-second clip generated in code, for comparing notch widths by ear |
| `dist/` | The TypeScript compiled to CommonJS with type declarations (`npm run build`), what npm consumers load |
| `Sources/RingoAway/` | The Swift package (`HearingNotchDesign`, `FindMyTone`, `HearingPreviewMusic`, `RingoAwayResources`) |
| `Sources/RingoAway/Resources/hearing-notch-golden.json` | 120 cases × ~50 frequencies of expected response; both languages test against this one file |
| `test/`, `Tests/` | `npm test` (Node's test runner) and `swift test` |

## The filter

- **Band**: centred geometrically on the tinnitus frequency `f`, −3 dB edges at `f·2^(−W/2)` and `f·2^(+W/2)`,
  `W` ∈ {½, ¾, 1} octave. Valid `f`: 250 Hz–13 kHz; anything else (missing, NaN, out of range) designs **nothing**.
- **Design**: order-8 Butterworth low-pass prototype → band-stop transform → bilinear transform with pre-warped edges:
  8 biquad sections (direct form coefficients, `a0 = 1`).
- **Measured** at 44.1 and 48 kHz, 250 Hz–12 kHz: at least 25 dB down across the inner 60 % of the band, a true zero at
  the centre, within 0.05 dB of flat from ¼ octave outside each edge. A cascade of standard notch biquads reached only
  −13 dB inside the band at the same flatness, which is why this design was chosen.
- **Edge lift** (optional, off by default): two RBJ peaking sections, ⅜ octave wide, centred 3⁄16 octave outside each
  edge, **+6 dB**. The shape follows Stein et al. 2015/2016; the level does not (see *Departures*).
- **Rebalance** (optional, off by default): Stein et al.'s "equalized" step as a fixed tilt. Three RBJ shelves (500 Hz
  −5 dB, 2 kHz +10 dB, 10 kHz −10 dB, slope 0.6), level-matched for pink noise: about +3 dB/octave from 1 to 4 kHz, a
  peak of about +4.7 dB, about 0 dB above 10 kHz.
- **Order**: rebalance → notch → edge lift (`designHearingFilter(sampleRate, f, W, edgeLift, rebalance)`).

In a browser, the sections run as a cascade of `IIRFilterNode`s (a `BiquadFilterNode` cannot take custom coefficients):

```ts
import { designHearingFilter } from './src/notch';
const sections = designHearingFilter(ctx.sampleRate, 6000, 1)!;
const nodes = sections.map(({ b, a }) => ctx.createIIRFilter(b, a));
nodes.reduce((prev, node) => (prev.connect(node), node), source as AudioNode).connect(ctx.destination);
```

## Find my tone

Built for people matching alone, on a phone or computer, following the matching literature:
1. A comfortable level, set once on a 1 kHz tone (all sounds capped at 25 % amplitude).
2. A typed-in frequency (from an audiogram) skips to the octave check; otherwise: tone or narrow-band noise.
3. **Likeness rating** (0–10) of 9 frequencies from 500 Hz to 12 kHz, two shuffled rounds (rating repeats better than
   forced choice; Hébert and colleagues; Neff et al. 2019). **"I can't hear it"** is its own answer, not a 0.
4. **Bracketing**: lower / same / higher, four rounds halving the step (½, ¼, ⅛, 1/12 octave).
5. **Octave check**: the same pitch, an octave lower and higher, unlabelled (about 25 % of people matching alone land
   an octave off; Mahboubi et al. 2012).
6. **Confidence** from whether the two rating rounds agree; a suggested width (¾ octave for a sure or typed-in match,
   1 octave otherwise), then the listener compares widths on music and keeps the widest they would enjoy daily.

## Departures from the published method, and why

| Published | Here | Why |
|---|---|---|
| Edge bands +20 dB (Stein et al. 2015, 2016) | +6 dB, optional | The studies equalised the music first; on ordinary music +20 dB clips and sounds harsh. Users asked for it because the tinnitus stood out more with the notch. |
| "Equalized" spectrum, amount not stated | A fixed, level-matched tilt, optional, nothing added above 10 kHz | A fixed curve can be specified and tested; many listeners find 10–16 kHz sharp. |
| Notch width fixed by the protocol (1 octave Okamoto; ½ Stein) | ½, ¾ or 1, suggested from match confidence, chosen by listening | Matches varied widely (a person's ten matches spread ~1,340 Hz in Stein 2016) and a quarter of Stein's dropouts cited the music's quality. |
| Pitch matching by bisection/2AFC, ten sessions averaged | Likeness rating + bracketing + octave check, one session, re-match monthly | A self-administered, one-sitting match; monthly re-matching to catch drift. |
| Both ears identical | Left, right or both | Unilateral tinnitus; with one ear chosen only that channel is filtered. |

## Golden vectors

`npm run golden` regenerates `Sources/RingoAway/Resources/hearing-notch-golden.json` (only when the design changes on
purpose), then `npm run build` and `swift test`. The Swift
port matches all 6,412 points to within 0.0001 dB (tolerance 0.01 dB).

## References

- Okamoto H, Stracke H, Stoll W, Pantev C. Listening to tailor-made notched music reduces tinnitus loudness and
  tinnitus-related auditory cortex activity. *PNAS* 2010;107(3):1207–10.
- Stein A, Engell A, Lau P, et al. Enhancing inhibition-induced plasticity in tinnitus – spectral energy contrasts in
  tailor-made notched music matter. *PLoS One* 2015;10(5):e0126494.
- Wunderlich R, Lau P, Stein A, et al. Impact of spectral notch width on neurophysiological plasticity and clinical
  effectiveness of the tailor-made notched music training. *PLoS One* 2015;10:e0138595.
- Stein A, Wunderlich R, Lau P, et al. Clinical trial on tonal tinnitus with tailor-made notched music training.
  *BMC Neurology* 2016;16:38.
- Mahboubi H, et al. 2012, on octave confusion in self-administered tinnitus pitch matching. PubMed 23130542.
- Neff P, et al. 2019, on tinnitus matching methods (likeness rating). PMC6900670.
- Wunderlich R, Stein A, Engell A, et al. Evaluation of iPod-based automated tinnitus pitch-matching. *J Am Acad
  Audiol* 2015;26(2):205–12.

## Licence

MIT. See `LICENSE`.

## Releasing

Change `src/` and `Sources/RingoAway/` together, run `npm run build`, `npm test` and `swift test`, commit `dist/`, and
tag a version (`vX.Y.Z`). Apps pin a tag.
