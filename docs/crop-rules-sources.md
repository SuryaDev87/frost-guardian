# Crop threshold sources

`services/risk_engine/data/crop_rules.json` holds **provisional** thresholds. Every stage has
`"provisional": true`. **No value below is verified against ICAR, KVK, IMD agromet or state
agriculture advisories yet.** They are development placeholders for the hackathon demo.

| Crop | Stages | Provisional critical temp (C) | Source | Verified by |
|---|---|---|---|---|
| mustard | seedling / flowering / pod_filling | -1.0 / 0.0 / 0.0 | _none yet — provisional placeholder_ | _not verified_ |
| potato | vegetative / tuber_bulking | -0.5 / 0.0 | _none yet — provisional placeholder_ | _not verified_ |
| wheat | tillering / flowering / grain_filling | -3.0 / -1.0 / -1.0 | _none yet — provisional placeholder_ | _not verified_ |
| tomato | seedling / flowering / fruiting | 2.0 / 1.0 / 1.0 | _none yet — provisional placeholder_ | _not verified_ |
| peas | seedling / flowering / pod_filling | -2.0 / 0.0 / 0.0 | _none yet — provisional placeholder_ | _not verified_ |
| chickpea | seedling / flowering / pod_filling | -2.0 / 0.0 / 0.0 | _none yet — provisional placeholder_ | _not verified_ |
| barley | tillering / flowering / grain_filling | -4.0 / -1.0 / -1.0 | _none yet — provisional placeholder_ | _not verified_ |
| lentil | seedling / flowering / pod_filling | -2.0 / 0.0 / 0.0 | _none yet — provisional placeholder_ | _not verified_ |
| onion | seedling / vegetative / bulb_development | 0.0 / -1.0 / 0.0 | _none yet — provisional placeholder_ | _not verified_ |

## Suggested references to verify next

- ICAR institute crop advisories (for example IARI, ICAR-IIWBR, ICAR-CPRI, ICAR-DGR).
- State agriculture department / Krishi Vigyan Kendra bulletins.
- IMD agromet advisories.

Do not copy a number into the JSON without a citation (title, publisher, link, date) and a
reviewer name. The rule files also contain English and Hindi guidance. Treat that guidance as
general information, not expert advice, and review it with an agriculture expert before use.

## How to add a crop

1. Add the crop and stages to `services/risk_engine/data/crop_rules.json` with
   `critical_c`, `provisional`, `recommendations`, `recommendations_hi`.
2. Add the same crop/stages to `CROP_STAGES` in `services/field_registry/core.py` and
   `frontend/src/services/types.ts` (and demo thresholds in `frontend/src/services/demo.ts`).
3. Add label keys `crop.<name>` and `stage.<name>` to `frontend/src/i18n/en.ts` and the other
   language files.
4. Add the crop to `CROPS` in `contracts/openapi.yaml`.
5. Add tests in `services/risk_engine/tests` and `services/field_registry/tests`.
