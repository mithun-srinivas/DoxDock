export function wrapMemeText(ctx, text, maxWidth) {
  const normalized = String(text ?? '').trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\r?\n/);
  const lines = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }

    if (current) lines.push(current);
  }

  return lines;
}

export function computeMemeFontSize(imageWidth, scale = 1) {
  const safeWidth = Math.max(1, Number(imageWidth) || 0);
  const safeScale = Math.max(0.3, Math.min(3, Number(scale) || 1));
  const base = Math.max(20, Math.round(safeWidth * 0.08));
  return Math.round(base * safeScale);
}

export function drawMemeOnCanvas(canvas, image, options = {}) {
  const {
    topText = '',
    bottomText = '',
    uppercase = true,
    fontScale = 1,
    textColor = '#FFFFFF',
    strokeColor = '#000000',
    paddingRatio = 0.05,
  } = options;

  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error('Invalid image dimensions');

  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);

  const fontSize = computeMemeFontSize(width, fontScale);
  const lineHeight = Math.round(fontSize * 1.15);
  const marginX = Math.round(width * paddingRatio);
  const marginY = Math.round(height * paddingRatio);
  const maxWidth = Math.max(40, width - marginX * 2);

  ctx.font = `900 ${fontSize}px Impact, Haettenschweiler, "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.12));
  ctx.fillStyle = textColor;
  ctx.strokeStyle = strokeColor;

  const topFormatted = uppercase ? String(topText).toUpperCase() : String(topText);
  const bottomFormatted = uppercase ? String(bottomText).toUpperCase() : String(bottomText);

  const topLines = wrapMemeText(ctx, topFormatted, maxWidth);
  ctx.textBaseline = 'top';
  topLines.forEach((line, idx) => {
    const y = marginY + idx * lineHeight;
    ctx.strokeText(line, width / 2, y);
    ctx.fillText(line, width / 2, y);
  });

  const bottomLines = wrapMemeText(ctx, bottomFormatted, maxWidth);
  ctx.textBaseline = 'bottom';
  bottomLines
    .slice()
    .reverse()
    .forEach((line, idx) => {
      const y = height - marginY - idx * lineHeight;
      ctx.strokeText(line, width / 2, y);
      ctx.fillText(line, width / 2, y);
    });
}

export function canvasToBlob(canvas, type = 'image/png', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to export meme image'));
      },
      type,
      quality
    );
  });
}
