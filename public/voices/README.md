# Recursos de voz de RutaSegura CR

RutaSegura genera el audio en el navegador. Los archivos de esta carpeta se sirven desde el mismo origen que la aplicación.

- [Ficha del modelo de voz en español carlfm](https://huggingface.co/rhasspy/piper-voices/blob/main/es/es_ES/carlfm/x_low/MODEL_CARD). Los pesos y la configuración proceden de la [distribución de voces de Diffusion Studio](https://huggingface.co/diffusionstudio/piper-voices/tree/main/es/es_ES/carlfm/x_low).
- `piper_phonemize.wasm` y `piper_phonemize.data` proceden de [@diffusionstudio/piper-wasm 1.0.0](https://www.npmjs.com/package/@diffusionstudio/piper-wasm/v/1.0.0). El [repositorio de compilación](https://github.com/diffusionstudio/piper-wasm) contiene los pasos de construcción y los enlaces al código fuente de sus componentes, entre ellos [Piper Phonemize](https://github.com/wide-video/piper-phonemize) y [eSpeak NG](https://github.com/espeak-ng/espeak-ng).
