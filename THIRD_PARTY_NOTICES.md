# Third-party model and data notices

## scam-sms-classifier-mini

The model weights in `scripts/scam-sms-model.json` are from [scam-sms-classifier-mini](https://huggingface.co/sumankrsh/scam-sms-classifier-mini), created by Suman Mukherjee and licensed under Apache License 2.0. The browser inference implementation follows the model's published feature and scoring description. The license text is included at [LICENSES/Apache-2.0.txt](./LICENSES/Apache-2.0.txt).

The model was trained using the UCI SMS Spam Collection, attributed to Tiago A. Almeida and José María Gómez Hidalgo, [UCI Machine Learning Repository](https://doi.org/10.24432/C5CC84), licensed under CC BY 4.0, and synthetic English/India-style examples published with the model. The CC BY 4.0 license text is included at [LICENSES/CC-BY-4.0.txt](./LICENSES/CC-BY-4.0.txt).

The model author's published held-out evaluation reports 95.2% F1 for model-only classification on its test set. This is the author's evaluation, not an independent or app-specific measurement; it does not establish accuracy on current real-world messages. The training data is mostly English SMS, partly synthetic, and not representative of Telugu/Kannada-script text or all present-day scams. Spam-like promotions may be flagged, and scams may be missed. The score is a second opinion, not proof that a message is fraudulent or safe.

## SmolVLM-256M-Instruct

The local screenshot analysis uses [SmolVLM-256M-Instruct](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct), published by Hugging Face and licensed under Apache License 2.0. Model files are downloaded from Hugging Face on first use and cached by the browser. This is a general-purpose vision-language model, not a scam classifier. Its observations may be inaccurate and are shown separately from the risk score.

## Inference runtime

Browser inference uses [Transformers.js](https://github.com/huggingface/transformers.js) (Apache License 2.0) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT License). The ONNX WebAssembly runtime is loaded from jsDelivr; image data is not sent to that CDN. The MIT license text is included at [LICENSES/MIT.txt](./LICENSES/MIT.txt).
