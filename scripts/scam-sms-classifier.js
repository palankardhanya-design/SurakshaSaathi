import model from './scam-sms-model.json' with { type: 'json' };

function normalize(text) {
  let normalized = String(text).toLowerCase().replace(/₹/g, ' rs ').replace(/[0-9]/g, '0');
  let ascii = '';
  for (const character of normalized) {
    const code = character.codePointAt(0);
    ascii += code >= 0x20 && code <= 0x7e ? character : ' ';
  }
  return ascii;
}

function wordFeatures(text) {
  const tokens = normalize(text).match(/[a-z0-9]{2,}/g) || [];
  const features = tokens.slice();
  for (let index = 0; index + 1 < tokens.length; index++) {
    features.push(`${tokens[index]} ${tokens[index + 1]}`);
  }
  return features;
}

function characterFeatures(text) {
  const features = [];
  for (const word of normalize(text).split(' ')) {
    if (!word) continue;
    const paddedWord = ` ${word} `;
    for (let length = 2; length <= 5 && length <= paddedWord.length; length++) {
      for (let index = 0; index + length <= paddedWord.length; index++) {
        features.push(paddedWord.slice(index, index + length));
      }
    }
  }
  return features;
}

function prepareBlock(block) {
  return {
    ...block,
    featureIndexes: new Map(block.features.map((feature, index) => [feature, index]))
  };
}

function blockScore(block, features) {
  const counts = new Map();
  for (const feature of features) {
    const index = block.featureIndexes.get(feature);
    if (index !== undefined) counts.set(index, (counts.get(index) || 0) + 1);
  }

  const values = [];
  let normSquared = 0;
  for (const [index, count] of counts) {
    const value = (1 + Math.log(count)) * block.idf[index];
    values.push([index, value]);
    normSquared += value * value;
  }

  const norm = Math.sqrt(normSquared);
  if (norm === 0) return 0;
  return values.reduce((score, [index, value]) => score + (value / norm) * block.coef[index], 0);
}

const wordBlock = prepareBlock(model.word);
const characterBlock = prepareBlock(model.char);

export function isHighRiskScore(score) {
  return Math.round(score * 100) === 100;
}

export function classifySms(text) {
  const hasUnsupportedScript = Array.from(text).some(character =>
    /\p{L}/u.test(character) && !/\p{Script=Latin}/u.test(character)
  );
  if (hasUnsupportedScript) {
    return { supported: false, score: null, threshold: model.threshold };
  }

  const score = 1 / (1 + Math.exp(-(
    model.intercept +
    blockScore(wordBlock, wordFeatures(text)) +
    blockScore(characterBlock, characterFeatures(text))
  )));

  return {
    supported: true,
    score,
    threshold: model.threshold,
    flagged: score >= model.threshold,
    highRisk: isHighRiskScore(score)
  };
}
