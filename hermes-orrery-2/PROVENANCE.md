# PROVENANCE — hermes-orrery-2 (Run 12, "Orrery (Hermes II)")

## Source

- **App:** an original build generated for this bench, not a vendored copy of a third-party project.
- **Model:** **Qwen4-35B-A3B Heretic, NVFP4** (`sandpies/Qwen4-35B-A3B-Heretic-Calib-NVFP4-Basalt`, the
  `GPTQ-NVFP4-DFlash2-v07` pack, built from `synthetic0x/Qwen4-35B-A3B-Heretic`), served by the
  [Basalt](https://github.com/jesdga95/basalt) engine v0.7.1 on **one RTX 5060 Ti 16 GB**. It ran locally via Hermes.
- **Correction (2026-12-08):** this run was first listed as "Qwen3.8-27B, abliterated GGUF". That was wrong. During
  the test the server answered under the previous brain's model name, so Hermes reported the old name. The
  server log shows that only Basalt + Qwen4 was running for the whole run.
- **Date:** 2026-12-08.
- **Brief:** the fixed Orrery Bench prompt: *"Make a beautiful simulation of the universe and solar system. should be
  sped up with adjustable time, realistic motion, orbits, stars. use threejs. Make the HUD well styled and conform to
  modern design principles."*
- **Run stats (server log):** about 49 requests. Context grew to about 195K tokens. Decode was 138–157 tok/s on the
  long writes (one turn wrote 49,853 tokens at 157.5 tok/s), and fresh prompt reads ran at about 7,300–8,750 tok/s.

## Legal basis

Brett's own build; no redistribution of third-party application code. The only embedded third-party IP below carries
its license and is kept intact.

## Third-party IP embedded in this build (preserved, not stripped)

| Asset | Where | License |
|---|---|---|
| **three.js r160** (core `three.module.js` + examples/jsm addons) | `vendor/three/` | MIT (three.js) |
