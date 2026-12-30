import { useEffect, useRef, useState } from 'react';
import { canvasToBlob, drawMemeOnCanvas } from './helpers.js';

export default function MemeGenerator() {
  const [imageFile, setImageFile] = useState(null);
  const [imageEl, setImageEl] = useState(null);
  const [topText, setTopText] = useState('');
  const [bottomText, setBottomText] = useState('');
  const [uppercase, setUppercase] = useState(true);
  const [fontScale, setFontScale] = useState(1);
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [strokeColor, setStrokeColor] = useState('#000000');
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!imageFile) {
      setImageEl(null);
      return;
    }

    const url = URL.createObjectURL(imageFile);
    const img = new Image();
    img.onload = () => {
      setError('');
      setImageEl(img);
    };
    img.onerror = () => {
      setError('Could not load that image.');
      setImageEl(null);
    };
    img.src = url;

    return () => {
      URL.revokeObjectURL(url);
      img.onload = null;
      img.onerror = null;
    };
  }, [imageFile]);

  useEffect(() => {
    if (!canvasRef.current || !imageEl) return;
    try {
      drawMemeOnCanvas(canvasRef.current, imageEl, {
        topText,
        bottomText,
        uppercase,
        fontScale,
        textColor,
        strokeColor,
      });
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to render meme');
    }
  }, [imageEl, topText, bottomText, uppercase, fontScale, textColor, strokeColor]);

  async function handleDownload() {
    if (!canvasRef.current || !imageEl || downloading) return;
    setDownloading(true);
    try {
      const blob = await canvasToBlob(canvasRef.current, 'image/png');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'meme.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download meme');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-4">
      <input
        type="file"
        accept="image/*"
        onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <input
          type="text"
          value={topText}
          onChange={(e) => setTopText(e.target.value)}
          placeholder="Top text"
        />
        <input
          type="text"
          value={bottomText}
          onChange={(e) => setBottomText(e.target.value)}
          placeholder="Bottom text"
        />
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={uppercase}
            onChange={(e) => setUppercase(e.target.checked)}
          />
          Uppercase
        </label>

        <label className="flex items-center gap-2">
          Size
          <input
            type="range"
            min="0.6"
            max="1.6"
            step="0.05"
            value={fontScale}
            onChange={(e) => setFontScale(Number(e.target.value))}
          />
        </label>

        <label className="flex items-center gap-2">
          Text
          <input
            type="color"
            value={textColor}
            onChange={(e) => setTextColor(e.target.value)}
          />
        </label>

        <label className="flex items-center gap-2">
          Outline
          <input
            type="color"
            value={strokeColor}
            onChange={(e) => setStrokeColor(e.target.value)}
          />
        </label>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <canvas
        ref={canvasRef}
        className={imageEl ? 'max-w-full rounded border' : 'hidden'}
      />

      {imageEl && (
        <button type="button" onClick={handleDownload} disabled={downloading}>
          {downloading ? 'Preparing...' : 'Download Meme'}
        </button>
      )}
    </div>
  );
}
