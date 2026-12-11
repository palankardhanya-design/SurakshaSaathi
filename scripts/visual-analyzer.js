import { AutoModelForVision2Seq, AutoProcessor, env, RawImage } from '@huggingface/transformers';

const MODEL_ID = 'HuggingFaceTB/SmolVLM-256M-Instruct';
const ONNX_RUNTIME_VERSION = '1.31.0-dev.20260914-8d85527a0';
let modelPromise;

env.backends.onnx.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ONNX_RUNTIME_VERSION}/dist/`;

async function loadModel(onProgress) {
  if (!modelPromise) {
    modelPromise = Promise.all([
      AutoProcessor.from_pretrained(MODEL_ID, { progress_callback: onProgress }),
      AutoModelForVision2Seq.from_pretrained(MODEL_ID, {
        dtype: 'q4',
        progress_callback: onProgress
      })
    ]).then(([processor, model]) => ({ processor, model }));
  }

  try {
    return await modelPromise;
  } catch (error) {
    modelPromise = undefined;
    throw error;
  }
}

export async function analyzeScreenshot(imageUrl, onProgress) {
  const { processor, model } = await loadModel(onProgress);
  const image = await RawImage.read(imageUrl);
  const messages = [{
    role: 'user',
    content: [
      { type: 'image' },
      {
        type: 'text',
        text: 'Inspect this screenshot directly for visible scam warning signs. Quote only text you can read in the image. Point out evidence such as requests for OTP or PIN, suspicious payment instructions, urgent threats, or questionable links. Do not treat a QR code or payment screen alone as proof of fraud. If the image is unclear or evidence is insufficient, say so. Keep the answer under 80 words.'
      }
    ]
  }];
  const prompt = processor.apply_chat_template(messages, { add_generation_prompt: true });
  const inputs = await processor(prompt, [image]);
  const output = await model.generate({
    ...inputs,
    max_new_tokens: 128,
    do_sample: false
  });
  const inputTokenCount = inputs.input_ids.tolist()[0].length;
  const answerTokens = output.tolist()[0].slice(inputTokenCount);
  const answer = processor.tokenizer.decode(answerTokens, { skip_special_tokens: true }).trim();

  if (!answer) {
    throw new Error('The visual model returned an empty analysis.');
  }
  return answer;
}
